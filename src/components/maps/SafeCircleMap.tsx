import React, { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  InfoWindow,
  Map as GoogleMapView,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import type { FamilyMember, SafeZone } from '../../types/safecircle';
import type { PoiSearchResult } from './PoiSearchBar';
import {
  classifyLocationFreshness,
  formatBatteryStatus,
  formatCoords,
  formatRelativeTime,
  isLowBattery,
} from '../../lib/geo';
import {
  AlertTriangle,
  Battery,
  BatteryCharging,
  BatteryWarning,
  ExternalLink,
  MapPin,
  ShieldPlus,
  Star,
} from 'lucide-react';

interface SafeZoneCircleOverlayProps {
  zone: SafeZone;
}

const SafeZoneCircleOverlay: React.FC<SafeZoneCircleOverlayProps> = ({ zone }) => {
  const map = useMap();
  const circleRef = useRef<google.maps.Circle | null>(null);

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.Circle) return;

    const circle = new google.maps.Circle({
      map,
      center: { lat: zone.latitude, lng: zone.longitude },
      radius: zone.radiusMeters,
      strokeColor: zone.isEnabled ? '#2563EB' : '#94A3B8',
      strokeOpacity: zone.isEnabled ? 0.85 : 0.45,
      strokeWeight: 2,
      fillColor: zone.isEnabled ? '#3B82F6' : '#CBD5E1',
      fillOpacity: zone.isEnabled ? 0.14 : 0.06,
      clickable: false,
    });
    circleRef.current = circle;

    return () => {
      circle.setMap(null);
      circleRef.current = null;
    };
  }, [map, zone.latitude, zone.longitude, zone.radiusMeters, zone.isEnabled]);

  return null;
};

interface TrafficLayerOverlayProps {
  enabled: boolean;
}

const TrafficLayerOverlay: React.FC<TrafficLayerOverlayProps> = ({ enabled }) => {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const trafficLayerRef = useRef<google.maps.TrafficLayer | null>(null);

  useEffect(() => {
    if (!map || !mapsLib?.TrafficLayer) return;

    if (!trafficLayerRef.current) {
      trafficLayerRef.current = new mapsLib.TrafficLayer();
    }

    if (enabled) {
      trafficLayerRef.current.setMap(map);
    } else {
      trafficLayerRef.current.setMap(null);
    }

    return () => {
      trafficLayerRef.current?.setMap(null);
    };
  }, [map, mapsLib, enabled]);

  return null;
};

interface RouteOverlayProps {
  origin?: { lat: number; lng: number } | null;
  destination?: { lat: number; lng: number } | null;
  onRouteComputed?: (summary: { distanceMeters: number; durationMillis: number } | null) => void;
}

const JourneyRouteOverlay: React.FC<RouteOverlayProps> = ({
  origin,
  destination,
  onRouteComputed,
}) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  useEffect(() => {
    if (!map || !routesLib || !origin || !destination) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      return;
    }

    let cancelled = false;
    const request = {
      origin: { lat: origin.lat, lng: origin.lng },
      destination: { lat: destination.lat, lng: destination.lng },
      travelMode: 'DRIVING',
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
    };

    (routesLib.Route as any)
      .computeRoutes(request)
      .then(({ routes }: { routes: any[] }) => {
        if (cancelled) return;
        polylinesRef.current.forEach((p) => p.setMap(null));
        polylinesRef.current = [];

        if (!routes || routes.length === 0) {
          onRouteComputed?.(null);
          return;
        }

        const primaryRoute = routes[0];
        const newPolylines: google.maps.Polyline[] = primaryRoute.createPolylines();
        newPolylines.forEach((poly) => {
          poly.setOptions({
            strokeColor: '#2563EB',
            strokeWeight: 5,
            strokeOpacity: 0.9,
          });
          poly.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport);
        }

        onRouteComputed?.({
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationMillis: primaryRoute.durationMillis ?? 0,
        });
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('429')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        if (!cancelled) onRouteComputed?.(null);
      });

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, routesLib, origin?.lat, origin?.lng, destination?.lat, destination?.lng]);

  return null;
};

const AVATAR_PALETTE = [
  '#2563EB',
  '#0F172A',
  '#0284C7',
  '#4F46E5',
  '#0D9488',
  '#1D4ED8',
];

export function getMemberInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getAvatarBg(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

interface MemberAvatarMarkerProps {
  uid: string;
  displayName: string;
  photoURL?: string;
  ringColor: string;
  isSos?: boolean;
  isSelf?: boolean;
  label: string;
  batteryLevel?: number;
  batteryCharging?: boolean;
}

const MemberAvatarMarkerContent: React.FC<MemberAvatarMarkerProps> = ({
  uid,
  displayName,
  photoURL,
  ringColor,
  isSos = false,
  isSelf = false,
  label,
  batteryLevel,
  batteryCharging,
}) => {
  const [imgError, setImgError] = useState(false);
  const initials = getMemberInitials(displayName);
  const fallbackBg = getAvatarBg(uid);
  const showPhoto = Boolean(photoURL && !imgError);
  const lowBatt = isLowBattery(batteryLevel, batteryCharging);

  return (
    <div className="flex flex-col items-center select-none cursor-pointer group">
      <div className="relative flex items-center justify-center">
        {isSos && (
          <span
            className="absolute inset-0 rounded-full animate-ping opacity-45"
            style={{ backgroundColor: '#DC2626' }}
          />
        )}
        <div
          className="relative w-11 h-11 rounded-full p-[3px] shadow-lg transition-transform duration-150 group-hover:scale-110 bg-white"
          style={{
            border: `3px solid ${ringColor}`,
          }}
        >
          {showPhoto ? (
            <img
              src={photoURL}
              alt={displayName}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full rounded-full object-cover bg-slate-100"
            />
          ) : (
            <div
              className="w-full h-full rounded-full flex items-center justify-center text-white font-display text-xs font-bold tracking-tight"
              style={{ backgroundColor: fallbackBg }}
            >
              {initials}
            </div>
          )}

          {/* Corner status indicator */}
          <span
            className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white shadow-sm"
            style={{ backgroundColor: lowBatt ? '#DC2626' : ringColor }}
          />
        </div>
      </div>

      {/* Compact name tag + low-battery alert + pointer tip anchored at coordinate */}
      <div className="mt-1 px-2 py-0.5 rounded-md bg-slate-900/90 text-white text-[10px] font-semibold tracking-tight shadow-md whitespace-nowrap max-w-[140px] truncate flex items-center gap-1">
        <span className="truncate">
          {label}
          {isSelf ? ' (You)' : ''}
        </span>
        {lowBatt && (
          <span className="text-red-300 font-mono tabular-nums shrink-0">
            · {Math.round(batteryLevel!)}%
          </span>
        )}
      </div>
      <div
        className="w-0 h-0 border-l-[6px] border-r-[6px] border-t-[7px] border-l-transparent border-r-transparent -mt-[1px]"
        style={{ borderTopColor: ringColor }}
      />
    </div>
  );
};

interface MapCameraPanProps {
  focusCoords?: { lat: number; lng: number } | null;
}

const MapCameraPan: React.FC<MapCameraPanProps> = ({ focusCoords }) => {
  const map = useMap();

  useEffect(() => {
    if (!map || !focusCoords) return;
    map.panTo(focusCoords);
    const currentZoom = map.getZoom() ?? 13;
    if (currentZoom < 15) {
      map.setZoom(15);
    }
  }, [map, focusCoords]);

  return null;
};

interface MemberMarkerProps {
  member: FamilyMember;
  isSelf: boolean;
}

const FamilyMemberMarker: React.FC<MemberMarkerProps> = ({ member, isSelf }) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [open, setOpen] = useState(false);
  const [infoImgError, setInfoImgError] = useState(false);

  if (
    !member.sharingEnabled ||
    typeof member.latitude !== 'number' ||
    typeof member.longitude !== 'number'
  ) {
    return null;
  }

  const freshness = classifyLocationFreshness(member.locationUpdatedAt, member.sharingEnabled);
  const ringColor =
    member.safetyStatus === 'sos'
      ? '#DC2626'
      : isSelf
      ? '#2563EB'
      : freshness === 'live'
      ? '#16A34A'
      : '#F59E0B';
  const shortName = member.displayName.trim().split(/\s+/)[0] || member.displayName;
  const initials = getMemberInitials(member.displayName);
  const batteryText = formatBatteryStatus(member.batteryLevel, member.batteryCharging);
  const lowBatt = isLowBattery(member.batteryLevel, member.batteryCharging);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: member.latitude, lng: member.longitude }}
        onClick={() => setOpen(true)}
        zIndex={member.safetyStatus === 'sos' ? 40 : isSelf ? 30 : 20}
        title={`${member.displayName} (${freshness})${batteryText ? ` · Battery ${batteryText}` : ''}`}
      >
        <MemberAvatarMarkerContent
          uid={member.uid}
          displayName={member.displayName}
          photoURL={member.photoURL}
          ringColor={ringColor}
          isSos={member.safetyStatus === 'sos'}
          isSelf={isSelf}
          label={shortName}
          batteryLevel={member.batteryLevel}
          batteryCharging={member.batteryCharging}
        />
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow anchor={marker} onCloseClick={() => setOpen(false)}>
          <div className="p-1 min-w-[190px] max-w-[240px] text-[#0F172A]">
            <div className="flex items-center gap-2.5 mb-2">
              {member.photoURL && !infoImgError ? (
                <img
                  src={member.photoURL}
                  alt={member.displayName}
                  referrerPolicy="no-referrer"
                  onError={() => setInfoImgError(true)}
                  className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div
                  className="w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                  style={{ backgroundColor: getAvatarBg(member.uid) }}
                >
                  {initials}
                </div>
              )}
              <div className="min-w-0">
                <p className="font-semibold text-sm truncate">
                  {member.displayName} {isSelf ? '(You)' : ''}
                </p>
                <p className="text-[11px] text-slate-500 capitalize">
                  {member.role} · {member.safetyStatus.replace('_', ' ')}
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-600">
              Signal: <span className="font-medium capitalize">{freshness}</span> ·{' '}
              {formatRelativeTime(member.locationUpdatedAt)}
            </p>
            {batteryText && (
              <p
                className={`text-xs mt-0.5 flex items-center gap-1.5 tabular-nums font-medium ${
                  lowBatt
                    ? 'text-[#DC2626]'
                    : member.batteryCharging
                    ? 'text-[#16A34A]'
                    : 'text-slate-600'
                }`}
              >
                {lowBatt ? (
                  <BatteryWarning className="w-3.5 h-3.5 shrink-0" />
                ) : member.batteryCharging ? (
                  <BatteryCharging className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Battery className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>Battery: {batteryText}</span>
              </p>
            )}
            <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
              {formatCoords(member.latitude, member.longitude)}
            </p>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

interface PoiMarkerProps {
  poi: PoiSearchResult;
  isSelected: boolean;
  onSelect: (poi: PoiSearchResult) => void;
  onClose: () => void;
  onCreateSafeZoneFromPoi?: (poi: PoiSearchResult) => void;
}

const PoiMarker: React.FC<PoiMarkerProps> = ({
  poi,
  isSelected,
  onSelect,
  onClose,
  onCreateSafeZoneFromPoi,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const distText =
    typeof poi.distanceMeters === 'number'
      ? poi.distanceMeters < 1000
        ? `${Math.round(poi.distanceMeters)} m away`
        : `${(poi.distanceMeters / 1000).toFixed(1)} km away`
      : '';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: poi.lat, lng: poi.lng }}
        onClick={() => onSelect(poi)}
        zIndex={isSelected ? 35 : 15}
        title={poi.name}
      >
        <Pin
          background={isSelected ? '#2563EB' : '#0284C7'}
          borderColor="#FFFFFF"
          glyphColor="#FFFFFF"
          scale={isSelected ? 1.15 : 1}
        />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose}>
          <div className="p-1 min-w-[190px] max-w-[240px] text-[#0F172A] space-y-1.5">
            <p className="font-semibold text-sm leading-snug">{poi.name}</p>
            {(poi.categoryLabel || typeof poi.rating === 'number') && (
              <div className="flex items-center gap-2 text-[11px] text-slate-600">
                {poi.categoryLabel && <span>{poi.categoryLabel}</span>}
                {typeof poi.rating === 'number' && (
                  <span className="inline-flex items-center gap-0.5 font-semibold text-amber-600 tabular-nums">
                    <Star className="w-3 h-3 fill-current" />
                    {poi.rating.toFixed(1)}
                  </span>
                )}
              </div>
            )}
            {poi.address && (
              <p className="text-xs text-slate-600 leading-snug">{poi.address}</p>
            )}
            {distText && (
              <p className="text-[11px] font-mono text-[#2563EB] font-medium tabular-nums">
                {distText}
              </p>
            )}
            <div className="flex items-center justify-between gap-3 pt-1.5 border-t border-slate-200">
              {onCreateSafeZoneFromPoi && (
                <button
                  type="button"
                  onClick={() => onCreateSafeZoneFromPoi(poi)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                >
                  <ShieldPlus className="w-3.5 h-3.5" />
                  Set Safe Zone
                </button>
              )}
              {poi.googleMapsURI && (
                <a
                  href={poi.googleMapsURI}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-[#2563EB]"
                >
                  Open Maps
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

interface SafeCircleMapProps {
  currentCoords: { lat: number; lng: number } | null;
  currentUid: string;
  currentUserName?: string;
  currentUserPhotoURL?: string;
  members: FamilyMember[];
  safeZones: SafeZone[];
  poiResults?: PoiSearchResult[];
  selectedPoiId?: string | null;
  onSelectPoi?: (poi: PoiSearchResult | null) => void;
  onCreateSafeZoneFromPoi?: (poi: PoiSearchResult) => void;
  routeOrigin?: { lat: number; lng: number } | null;
  routeDestination?: { lat: number; lng: number } | null;
  onRouteComputed?: (summary: { distanceMeters: number; durationMillis: number } | null) => void;
  onMapClickPick?: (coords: { lat: number; lng: number }) => void;
  pickedCenter?: { lat: number; lng: number } | null;
  focusCoords?: { lat: number; lng: number } | null;
  showTraffic?: boolean;
  heightClass?: string;
}

export const SafeCircleMap: React.FC<SafeCircleMapProps> = ({
  currentCoords,
  currentUid,
  currentUserName = 'You',
  currentUserPhotoURL,
  members,
  safeZones,
  poiResults = [],
  selectedPoiId = null,
  onSelectPoi,
  onCreateSafeZoneFromPoi,
  routeOrigin,
  routeDestination,
  onRouteComputed,
  onMapClickPick,
  pickedCenter,
  focusCoords,
  showTraffic = false,
  heightClass = 'h-[320px] sm:h-[440px] lg:h-[560px]',
}) => {
  const status = useApiLoadingStatus();
  const [selfMarkerRef, selfMarker] = useAdvancedMarkerRef();
  const [selfInfoOpen, setSelfInfoOpen] = useState(false);

  const fallbackCenter = currentCoords ||
    pickedCenter ||
    members.find((m) => m.sharingEnabled && typeof m.latitude === 'number' && typeof m.longitude === 'number')
      ? (() => {
          if (currentCoords) return currentCoords;
          if (pickedCenter) return pickedCenter;
          const m = members.find(
            (x) => x.sharingEnabled && typeof x.latitude === 'number' && typeof x.longitude === 'number'
          );
          return m ? { lat: m.latitude!, lng: m.longitude! } : { lat: 13.0827, lng: 80.2707 };
        })()
      : { lat: 13.0827, lng: 80.2707 };

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div
        className={`${heightClass} w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 flex flex-col items-center justify-center p-6 text-center`}
      >
        <AlertTriangle className="w-8 h-8 text-[#F59E0B] mb-2" />
        <p className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
          Google Maps failed to load
        </p>
        <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1 max-w-md">
          Please check your network connection or Google Maps API key configuration. Location sharing and SOS alerts remain functional.
        </p>
      </div>
    );
  }

  return (
    <div
      className={`${heightClass} w-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 relative bg-slate-100 dark:bg-slate-900`}
    >
      <GoogleMapView
        mapId="DEMO_MAP_ID"
        defaultCenter={fallbackCenter}
        defaultZoom={13}
        gestureHandling="greedy"
        disableDefaultUI={false}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
        onClick={(e) => {
          if (onMapClickPick && e.detail.latLng) {
            onMapClickPick({ lat: e.detail.latLng.lat, lng: e.detail.latLng.lng });
          }
        }}
      >
        <MapCameraPan focusCoords={focusCoords} />
        <TrafficLayerOverlay enabled={showTraffic} />

        {/* User's own device GPS position when not already rendered by a sharing member marker */}
        {currentCoords && !members.some((m) => m.uid === currentUid && m.sharingEnabled) && (
          <>
            <AdvancedMarker
              ref={selfMarkerRef}
              position={currentCoords}
              onClick={() => setSelfInfoOpen(true)}
              zIndex={30}
              title={`${currentUserName} (Device GPS)`}
            >
              <MemberAvatarMarkerContent
                uid={currentUid}
                displayName={currentUserName}
                photoURL={currentUserPhotoURL}
                ringColor="#2563EB"
                isSelf
                label={currentUserName.trim().split(/\s+/)[0] || 'You'}
              />
            </AdvancedMarker>
            {selfInfoOpen && selfMarker && (
              <InfoWindow anchor={selfMarker} onCloseClick={() => setSelfInfoOpen(false)}>
                <div className="p-1 text-[#0F172A]">
                  <p className="font-semibold text-sm">{currentUserName} (Device GPS)</p>
                  <p className="text-[11px] text-slate-500">
                    Visible only to you until you enable sharing
                  </p>
                  <p className="text-xs font-mono tabular-nums text-slate-600 mt-1">
                    {formatCoords(currentCoords.lat, currentCoords.lng)}
                  </p>
                </div>
              </InfoWindow>
            )}
          </>
        )}

        {/* Permitted family member markers */}
        {members.map((member) => (
          <FamilyMemberMarker
            key={member.uid}
            member={member}
            isSelf={member.uid === currentUid}
          />
        ))}

        {/* Safe Zone pin preview when picking */}
        {pickedCenter && (
          <AdvancedMarker position={pickedCenter} title="Selected Safe Zone Center">
            <Pin background="#0F172A" borderColor="#FFFFFF" glyphColor="#FFFFFF">
              <MapPin className="w-3.5 h-3.5" />
            </Pin>
          </AdvancedMarker>
        )}

        {/* Nearby Google Places POI markers */}
        {poiResults.map((poi) => (
          <PoiMarker
            key={poi.id}
            poi={poi}
            isSelected={poi.id === selectedPoiId}
            onSelect={(p) => onSelectPoi?.(p)}
            onClose={() => onSelectPoi?.(null)}
            onCreateSafeZoneFromPoi={onCreateSafeZoneFromPoi}
          />
        ))}

        {/* Destination marker if journey active */}
        {routeDestination && (
          <AdvancedMarker position={routeDestination} title="Journey Destination">
            <Pin background="#16A34A" borderColor="#FFFFFF" glyphColor="#FFFFFF" />
          </AdvancedMarker>
        )}

        {/* Safe Zone Circles */}
        {safeZones.map((zone) => (
          <SafeZoneCircleOverlay key={zone.id} zone={zone} />
        ))}

        {/* Modern Routes API Polyline */}
        <JourneyRouteOverlay
          origin={routeOrigin}
          destination={routeDestination}
          onRouteComputed={onRouteComputed}
        />
      </GoogleMapView>
    </div>
  );
};
