import React, { useState } from 'react';
import {
  Battery,
  BatteryCharging,
  BatteryWarning,
  Bell,
  BellOff,
  BellRing,
  Box,
  Crosshair,
  ExternalLink,
  LocateFixed,
  MapPin,
  Plus,
  Radio,
  Search,
  Shield,
  Sparkles,
  TrafficCone,
  Trash2,
} from 'lucide-react';
import type {
  FamilyGroup,
  FamilyMember,
  Journey,
  LanguageCode,
  LocationPermissionState,
  MapsGroundingSource,
  SafeZone,
  SafeZoneCategory,
  SafeZoneHistoryEvent,
  SharingDuration,
  UserProfile,
} from '../../types/safecircle';
import { getMemberInitials, SafeCircleMap } from '../maps/SafeCircleMap';
import { MapMarkerLegend } from '../maps/MapMarkerLegend';
import { SafeZoneHistoryLog } from '../maps/SafeZoneHistoryLog';
import { PlaceAutocompleteInput } from '../maps/PlaceAutocompleteInput';
import { PoiSearchBar, type PoiSearchResult } from '../maps/PoiSearchBar';
import {
  clearSafeZoneHistory,
  createSafeZone,
  deleteSafeZone,
  updateSafeZone,
} from '../../lib/firestoreService';
import {
  classifyLocationFreshness,
  formatBatteryStatus,
  formatCoords,
  formatRelativeTime,
  isLowBattery,
} from '../../lib/geo';
import { ConfirmDialog } from '../ConfirmDialog';

const MemberStripAvatar: React.FC<{
  name: string;
  photoURL?: string;
  ringColor: string;
}> = ({ name, photoURL, ringColor }) => {
  const [imgError, setImgError] = useState(false);
  if (photoURL && !imgError) {
    return (
      <img
        src={photoURL}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className="w-7 h-7 rounded-full object-cover shrink-0"
        style={{ border: `2px solid ${ringColor}` }}
      />
    );
  }
  return (
    <span
      className="w-7 h-7 rounded-full text-white text-[11px] font-bold flex items-center justify-center shrink-0"
      style={{ backgroundColor: '#0F172A', border: `2px solid ${ringColor}` }}
    >
      {getMemberInitials(name)}
    </span>
  );
};

interface MapAndZonesViewProps {
  profile: UserProfile;
  language: LanguageCode;
  activeGroup: FamilyGroup | null;
  members: FamilyMember[];
  myMember: FamilyMember | null;
  safeZones: SafeZone[];
  safeZoneHistory: SafeZoneHistoryEvent[];
  activeJourney: Journey | null;
  currentCoords: { lat: number; lng: number; accuracy?: number } | null;
  permissionState: LocationPermissionState;
  deviceBattery?: { level: number; charging: boolean } | null;
  onRequestGps: () => void;
  onToggleSharing: (enabled: boolean, duration: SharingDuration) => void;
  onOpen3D?: () => void;
}

export const MapAndZonesView: React.FC<MapAndZonesViewProps> = ({
  profile,
  language,
  activeGroup,
  members,
  myMember,
  safeZones,
  safeZoneHistory,
  activeJourney,
  currentCoords,
  permissionState,
  deviceBattery,
  onRequestGps,
  onToggleSharing,
  onOpen3D,
}) => {
  const isTa = language === 'ta';
  const [zoneName, setZoneName] = useState('');
  const [zoneSearch, setZoneSearch] = useState('');
  const [zoneCategory, setZoneCategory] = useState<SafeZoneCategory>('home');
  const [zoneRadius, setZoneRadius] = useState(250);
  const [pickedCenter, setPickedCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [notifyArrival, setNotifyArrival] = useState(true);
  const [notifyDeparture, setNotifyDeparture] = useState(true);
  const [busy, setBusy] = useState(false);
  const [zoneError, setZoneError] = useState<string | null>(null);
  const [updatingZoneId, setUpdatingZoneId] = useState<string | null>(null);
  const [zoneListError, setZoneListError] = useState<string | null>(null);
  const [pendingDeleteZone, setPendingDeleteZone] = useState<SafeZone | null>(null);
  const [focusCoords, setFocusCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [poiResults, setPoiResults] = useState<PoiSearchResult[]>([]);
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);
  const [groundingQuery, setGroundingQuery] = useState('');
  const [groundingLoading, setGroundingLoading] = useState(false);
  const [groundingError, setGroundingError] = useState<string | null>(null);
  const [groundingAnswer, setGroundingAnswer] = useState<string | null>(null);
  const [groundingSources, setGroundingSources] = useState<MapsGroundingSource[]>([]);
  const [showTraffic, setShowTraffic] = useState<boolean>(() => {
    try {
      return localStorage.getItem('safecircle_traffic_layer') === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleTraffic = () => {
    setShowTraffic((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('safecircle_traffic_layer', String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const visibleMembers = members.filter(
    (m) => m.sharingEnabled && typeof m.latitude === 'number' && typeof m.longitude === 'number'
  );

  const poiSearchAnchor = currentCoords
    ? { lat: currentCoords.lat, lng: currentCoords.lng }
    : visibleMembers[0]
    ? { lat: visibleMembers[0].latitude!, lng: visibleMembers[0].longitude! }
    : { lat: 13.0827, lng: 80.2707 };

  const handleUsePoiAsSafeZone = (poi: PoiSearchResult) => {
    setPickedCenter({ lat: poi.lat, lng: poi.lng });
    setFocusCoords({ lat: poi.lat, lng: poi.lng });
    setZoneName(poi.name.slice(0, 80));
    setZoneSearch(poi.address || poi.name);
    if (poi.primaryType?.includes('hospital') || poi.primaryType?.includes('doctor')) {
      setZoneCategory('hospital');
    } else if (poi.primaryType?.includes('school')) {
      setZoneCategory('school');
    } else if (poi.primaryType?.includes('university')) {
      setZoneCategory('college');
    } else {
      setZoneCategory('custom');
    }
    setZoneError(null);
  };

  const handleCreateZone = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCoords = pickedCenter || currentCoords;
    if (!zoneName.trim()) {
      setZoneError('Please enter a name for this Safe Zone.');
      return;
    }
    if (!targetCoords) {
      setZoneError('Click on the map, search an address, or enable GPS to pick a center point.');
      return;
    }

    setBusy(true);
    setZoneError(null);
    try {
      await createSafeZone({
        userId: profile.uid,
        name: zoneName,
        category: zoneCategory,
        latitude: targetCoords.lat,
        longitude: targetCoords.lng,
        radiusMeters: zoneRadius,
        notifyArrival,
        notifyDeparture,
      });
      setZoneName('');
      setZoneSearch('');
      setPickedCenter(null);
    } catch (err: unknown) {
      setZoneError(err instanceof Error ? err.message : 'Failed to create Safe Zone.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleZoneEnabled = async (zone: SafeZone) => {
    setUpdatingZoneId(zone.id);
    setZoneListError(null);
    try {
      await updateSafeZone(zone.id, { isEnabled: !zone.isEnabled });
    } catch (err: unknown) {
      setZoneListError(
        err instanceof Error ? err.message : 'Failed to update Safe Zone tracking.'
      );
    } finally {
      setUpdatingZoneId(null);
    }
  };

  const handleToggleZoneNotifications = async (zone: SafeZone) => {
    const hasAlerts = zone.notifyArrival || zone.notifyDeparture;
    const nextEnabled = !hasAlerts;
    setUpdatingZoneId(zone.id);
    setZoneListError(null);
    try {
      await updateSafeZone(zone.id, {
        notifyArrival: nextEnabled,
        notifyDeparture: nextEnabled,
      });
    } catch (err: unknown) {
      setZoneListError(
        err instanceof Error ? err.message : 'Failed to update Safe Zone notifications.'
      );
    } finally {
      setUpdatingZoneId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-sky-900/50">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance text-[#0F172A] dark:text-white">
            {isTa ? 'நேரடி வரைபடம் & பாதுகாப்பு மண்டலங்கள்' : 'Live Family Map & Safe Zones'}
          </h1>
          <p className="text-sm text-[#64748B] dark:text-slate-400">
            {isTa
              ? 'அனுமதிக்கப்பட்ட குடும்ப உறுப்பினர்களின் இருப்பிடம், நேரடி போக்குவரத்து நெரிசல் மற்றும் பாதுகாப்பு மண்டலங்களைக் காண்க.'
              : 'Track permitted family pins, visualize live road congestion, and configure geofenced Safe Zones.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpen3D && (
            <button
              type="button"
              onClick={onOpen3D}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white dark:bg-[#0C1532] border border-[#0EA5E9]/45 text-xs font-semibold text-[#2563EB] dark:text-[#38BDF8] hover:bg-blue-50 dark:hover:bg-sky-950/50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Box className="w-4 h-4" />
              {isTa ? '3D பாதுகாப்பு காட்சி' : '3D Safety Twin'}
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleTraffic}
            aria-pressed={showTraffic}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              showTraffic
                ? 'ts-btn-primary border-transparent text-white'
                : 'bg-white dark:bg-[#0C1532] border-slate-200 dark:border-sky-900/50 text-[#0F172A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-sky-950/40'
            }`}
          >
            <TrafficCone className={`w-4 h-4 ${showTraffic ? 'text-[#F59E0B]' : 'text-[#0EA5E9]'}`} />
            {isTa
              ? showTraffic
                ? 'போக்குவரத்து: இயக்கம்'
                : 'போக்குவரத்து அடுக்கு'
              : showTraffic
              ? 'Live Traffic: On'
              : 'Live Traffic'}
          </button>

          <button
            type="button"
            onClick={onRequestGps}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-sky-950/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <LocateFixed className="w-4 h-4 text-[#0EA5E9]" />
            {permissionState === 'granted' ? 'Refresh GPS' : 'Enable GPS'}
          </button>

          {myMember?.sharingEnabled ? (
            <button
              type="button"
              onClick={() => onToggleSharing(false, 'off')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#DC2626] text-white text-xs font-semibold hover:bg-red-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Stop Sharing
            </button>
          ) : (
            <button
              type="button"
              disabled={!activeGroup}
              onClick={() => onToggleSharing(true, '1h')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl ts-btn-primary text-white text-xs font-semibold disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Radio className="w-4 h-4" />
              Share Location (1h)
            </button>
          )}
        </div>
      </div>

      {/* Map + Safe Zone Builder Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 min-w-0 space-y-3">
          <PoiSearchBar
            searchAnchor={poiSearchAnchor}
            hasUserGps={Boolean(currentCoords)}
            language={language}
            results={poiResults}
            selectedPoiId={selectedPoiId}
            onResultsChange={(next) => {
              setPoiResults(next);
              setSelectedPoiId(next[0]?.id ?? null);
            }}
            onSelectPoi={(poi) => {
              setSelectedPoiId(poi.id);
              setFocusCoords({ lat: poi.lat, lng: poi.lng });
            }}
            onUseAsSafeZone={handleUsePoiAsSafeZone}
            onClear={() => {
              setPoiResults([]);
              setSelectedPoiId(null);
            }}
            onRequestGps={onRequestGps}
          />

          {/* Map Layers & Congestion Legend Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleTraffic}
                aria-pressed={showTraffic}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  showTraffic
                    ? 'ts-btn-primary text-white'
                    : 'bg-slate-100 dark:bg-[#081028] border border-transparent dark:border-sky-900/50 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-sky-950/50'
                }`}
              >
                <TrafficCone className="w-3.5 h-3.5" />
                {isTa ? 'போக்குவரத்து நெரிசல்' : 'Traffic Congestion'}
              </button>

              {currentCoords && (
                <button
                  type="button"
                  onClick={() => setFocusCoords({ lat: currentCoords.lat, lng: currentCoords.lng })}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#081028] border border-transparent dark:border-sky-900/50 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-sky-950/50 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Crosshair className="w-3.5 h-3.5 text-[#0EA5E9]" />
                  {isTa ? 'என் இடம்' : 'Center on Me'}
                </button>
              )}
            </div>

            {showTraffic ? (
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#64748B] dark:text-slate-300">
                <span className="text-[#0F172A] dark:text-slate-200 font-semibold">
                  {isTa ? 'நெரிசல் நிலை:' : 'Congestion:'}
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-3 h-1.5 rounded-sm bg-[#16A34A]" aria-hidden="true" />
                  {isTa ? 'சீராக உள்ளது' : 'Fast'}
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-3 h-1.5 rounded-sm bg-[#F59E0B]" aria-hidden="true" />
                  {isTa ? 'மிதமானது' : 'Moderate'}
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-3 h-1.5 rounded-sm bg-[#EF4444]" aria-hidden="true" />
                  {isTa ? 'அதிகம்' : 'Heavy'}
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className="w-3 h-1.5 rounded-sm bg-[#991B1B]" aria-hidden="true" />
                  {isTa ? 'கடுமையானது' : 'Severe'}
                </span>
              </div>
            ) : (
              <span className="text-xs text-[#64748B] dark:text-slate-400">
                {isTa
                  ? 'பாதுகாப்பான பயணத்திற்கு நேரடி போக்குவரத்தை இயக்கவும்.'
                  : 'Toggle Traffic Congestion to inspect road conditions before traveling.'}
              </span>
            )}
          </div>

          <div className="relative">
            <SafeCircleMap
              currentCoords={currentCoords}
              currentUid={profile.uid}
              currentUserName={profile.fullName}
              currentUserPhotoURL={profile.photoURL}
              members={members}
              safeZones={safeZones}
              poiResults={poiResults}
              selectedPoiId={selectedPoiId}
              onSelectPoi={(poi) => {
                setSelectedPoiId(poi?.id ?? null);
                if (poi) {
                  setFocusCoords({ lat: poi.lat, lng: poi.lng });
                }
              }}
              onCreateSafeZoneFromPoi={handleUsePoiAsSafeZone}
              routeOrigin={
                activeJourney &&
                typeof activeJourney.startLat === 'number' &&
                typeof activeJourney.startLng === 'number'
                  ? { lat: activeJourney.startLat, lng: activeJourney.startLng }
                  : null
              }
              routeDestination={
                activeJourney &&
                typeof activeJourney.destLat === 'number' &&
                typeof activeJourney.destLng === 'number'
                  ? { lat: activeJourney.destLat, lng: activeJourney.destLng }
                  : null
              }
              onMapClickPick={(coords) => setPickedCenter(coords)}
              pickedCenter={pickedCenter}
              focusCoords={focusCoords}
              showTraffic={showTraffic}
            />
            <MapMarkerLegend
              language={language}
              activeZonesCount={safeZones.filter((z) => z.isEnabled).length}
              pausedZonesCount={safeZones.filter((z) => !z.isEnabled).length}
              hasActiveJourney={Boolean(activeJourney)}
              hasPoiResults={poiResults.length > 0}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] dark:text-slate-400 px-1">
            <span>
              Tip: Click anywhere on the map to choose a Safe Zone center point, or click a family pin below to focus.
            </span>
            <span className="font-mono tabular-nums">
              {currentCoords
                ? `GPS: ${formatCoords(currentCoords.lat, currentCoords.lng)} (±${Math.round(
                    currentCoords.accuracy || 0
                  )}m)`
                : `GPS: ${permissionState}`}
            </span>
          </div>

          {/* Family Marker Strip (click any member pin to pan the map) */}
          {(visibleMembers.length > 0 || currentCoords) && (
            <div className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold">
                  {isTa ? 'வரைபடத்தில் உள்ள குடும்ப உறுப்பினர்கள்' : 'Active Map Pins'}
                </h2>
                <div className="flex items-center gap-3 text-[11px] text-[#64748B] dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#2563EB]" /> You
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#16A34A]" /> Live
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#F59E0B]" /> Stale
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#DC2626]" /> SOS
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                {currentCoords &&
                  !visibleMembers.some((m) => m.uid === profile.uid) && (
                    <button
                      type="button"
                      onClick={() =>
                        setFocusCoords({ lat: currentCoords.lat, lng: currentCoords.lng })
                      }
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-sky-900/50 hover:border-[#0EA5E9] bg-slate-50 dark:bg-[#081028] transition-colors cursor-pointer"
                    >
                      <MemberStripAvatar
                        name={profile.fullName}
                        photoURL={profile.photoURL}
                        ringColor="#2563EB"
                      />
                      <div className="text-left">
                        <p className="text-xs font-semibold leading-tight">
                          {profile.fullName} (You)
                        </p>
                        <p className="text-[11px] text-[#64748B] dark:text-slate-400 tabular-nums">
                          Device GPS · Private
                          {deviceBattery ? ` · ${formatBatteryStatus(deviceBattery.level, deviceBattery.charging)}` : ''}
                        </p>
                      </div>
                    </button>
                  )}

                {visibleMembers.map((m) => {
                  const isSelf = m.uid === profile.uid;
                  const freshness = classifyLocationFreshness(
                    m.locationUpdatedAt,
                    m.sharingEnabled
                  );
                  const battLevel = isSelf && deviceBattery ? deviceBattery.level : m.batteryLevel;
                  const battCharging = isSelf && deviceBattery ? deviceBattery.charging : m.batteryCharging;
                  const battLabel = formatBatteryStatus(battLevel, battCharging);
                  const lowBatt = isLowBattery(battLevel, battCharging);
                  const ringColor =
                    m.safetyStatus === 'sos'
                      ? '#DC2626'
                      : isSelf
                      ? '#2563EB'
                      : freshness === 'live'
                      ? '#16A34A'
                      : '#F59E0B';
                  return (
                    <button
                      key={m.uid}
                      type="button"
                      onClick={() =>
                        setFocusCoords({ lat: m.latitude!, lng: m.longitude! })
                      }
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-sky-900/50 hover:border-[#0EA5E9] bg-slate-50 dark:bg-[#081028] transition-colors cursor-pointer"
                    >
                      <MemberStripAvatar
                        name={m.displayName}
                        photoURL={m.photoURL}
                        ringColor={ringColor}
                      />
                      <div className="text-left">
                        <p className="text-xs font-semibold leading-tight">
                          {m.displayName} {isSelf ? '(You)' : ''}
                        </p>
                        <p className="text-[11px] text-[#64748B] dark:text-slate-400 capitalize tabular-nums flex items-center gap-1">
                          <span>
                            {m.safetyStatus === 'sos' ? 'SOS Active' : freshness} ·{' '}
                            {formatRelativeTime(m.locationUpdatedAt)}
                          </span>
                          {battLabel && (
                            <span
                              className={`inline-flex items-center gap-0.5 font-semibold ${
                                lowBatt
                                  ? 'text-[#DC2626]'
                                  : battCharging
                                  ? 'text-[#16A34A]'
                                  : ''
                              }`}
                            >
                              {' · '}
                              {lowBatt ? (
                                <BatteryWarning className="w-3 h-3" />
                              ) : battCharging ? (
                                <BatteryCharging className="w-3 h-3" />
                              ) : (
                                <Battery className="w-3 h-3" />
                              )}
                              {battLabel}
                            </span>
                          )}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {/* AI Local Safety & Safe Havens (Google Maps Grounding) */}
          <div className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#0EA5E9]" />
                <h2 className="font-display text-sm font-bold text-[#0F172A] dark:text-white">
                  {isTa
                    ? 'AI பாதுகாப்பான இடங்கள் வழிகாட்டி (Google Maps Grounding)'
                    : 'AI Local Safety & Safe Havens (Google Maps Grounding)'}
                </h2>
              </div>
              <span className="text-[11px] font-mono text-[#64748B] dark:text-slate-400">
                Anchor: {formatCoords(poiSearchAnchor.lat, poiSearchAnchor.lng)}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {(isTa
                ? [
                    'அருகிலுள்ள 24 மணி நேர மருத்துவமனைகள் எவை?',
                    'இங்கு அருகிலுள்ள காவல் நிலையங்கள் எவை?',
                    'பாதுகாப்பான பேருந்து / ரயில் நிலையங்கள் எவை?',
                  ]
                : [
                    'Nearest 24/7 hospitals and emergency clinics near me',
                    'Nearest police stations and help desks near me',
                    'Well-lit public transit hubs and safe spots nearby',
                  ]
              ).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={groundingLoading}
                  onClick={async () => {
                    setGroundingQuery(preset);
                    setGroundingLoading(true);
                    setGroundingError(null);
                    try {
                      const res = await fetch('/api/ai/maps-grounding', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          query: preset,
                          language,
                          lat: poiSearchAnchor.lat,
                          lng: poiSearchAnchor.lng,
                        }),
                      });
                      const data = await res.json();
                      if (!res.ok) {
                        throw new Error(data.error || 'Maps grounding query failed.');
                      }
                      setGroundingAnswer(data.reply || null);
                      setGroundingSources(
                        Array.isArray(data.groundingSources) ? data.groundingSources : []
                      );
                    } catch (err: unknown) {
                      setGroundingError(
                        err instanceof Error ? err.message : 'Unable to fetch Maps grounding data.'
                      );
                    } finally {
                      setGroundingLoading(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-sky-900/50 bg-slate-50 dark:bg-[#081028] hover:border-[#0EA5E9] text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {preset}
                </button>
              ))}
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!groundingQuery.trim() || groundingLoading) return;
                setGroundingLoading(true);
                setGroundingError(null);
                try {
                  const res = await fetch('/api/ai/maps-grounding', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      query: groundingQuery.trim(),
                      language,
                      lat: poiSearchAnchor.lat,
                      lng: poiSearchAnchor.lng,
                    }),
                  });
                  const data = await res.json();
                  if (!res.ok) {
                    throw new Error(data.error || 'Maps grounding query failed.');
                  }
                  setGroundingAnswer(data.reply || null);
                  setGroundingSources(
                    Array.isArray(data.groundingSources) ? data.groundingSources : []
                  );
                } catch (err: unknown) {
                  setGroundingError(
                    err instanceof Error ? err.message : 'Unable to fetch Maps grounding data.'
                  );
                } finally {
                  setGroundingLoading(false);
                }
              }}
              className="flex items-center gap-2"
            >
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={groundingQuery}
                  onChange={(e) => setGroundingQuery(e.target.value)}
                  placeholder={
                    isTa
                      ? 'அருகிலுள்ள பாதுகாப்பான இடங்களைப் பற்றி கேளுங்கள்...'
                      : 'Ask Google Maps grounded AI about nearby safe spots, clinics, or routes...'
                  }
                  className="w-full pl-10 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
                />
              </div>
              <button
                type="submit"
                disabled={groundingLoading || !groundingQuery.trim()}
                className="px-4 py-2 rounded-xl ts-btn-primary text-white text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                {groundingLoading
                  ? isTa
                    ? 'தேடுகிறது...'
                    : 'Searching...'
                  : isTa
                  ? 'கேள்'
                  : 'Ask Maps AI'}
              </button>
            </form>

            {groundingError && (
              <p className="text-xs text-[#DC2626] dark:text-red-400">{groundingError}</p>
            )}

            {(groundingAnswer || groundingSources.length > 0) && (
              <div className="rounded-xl bg-slate-50 dark:bg-[#081028] border border-slate-200 dark:border-sky-900/50 p-3.5 space-y-3">
                {groundingAnswer && (
                  <p className="text-xs sm:text-sm text-[#0F172A] dark:text-slate-100 leading-relaxed whitespace-pre-wrap">
                    {groundingAnswer}
                  </p>
                )}

                {groundingSources.length > 0 && (
                  <div className="pt-2.5 border-t border-slate-200/80 dark:border-sky-900/40 space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB] dark:text-[#38BDF8] flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      <span>
                        {isTa
                          ? 'Google Maps சரிபார்க்கப்பட்ட இடங்கள்'
                          : 'Verified Google Maps Sources'}
                      </span>
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {groundingSources.map((src, idx) => (
                        <div
                          key={`${src.uri}-${idx}`}
                          className="rounded-lg bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 p-2.5 space-y-1"
                        >
                          <a
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] dark:text-[#38BDF8] hover:underline"
                          >
                            <span>{src.title}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                          {src.reviewSnippets && src.reviewSnippets.length > 0 && (
                            <p className="text-[11px] text-[#64748B] dark:text-slate-400 leading-snug line-clamp-2">
                              “{src.reviewSnippets[0].text}”
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Safe Zone Creator & List */}
        <div className="lg:col-span-4 min-w-0 space-y-5">
          <form
            onSubmit={(e) => void handleCreateZone(e)}
            className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Shield className="w-5 h-5 text-[#0EA5E9]" />
              <h2 className="font-display text-base font-bold">Create Safe Zone</h2>
            </div>

            <PlaceAutocompleteInput
              id="safezone-search"
              label="Search Address (optional)"
              value={zoneSearch}
              onChange={setZoneSearch}
              locationBias={poiSearchAnchor}
              placeholder="Search Home, College, Office..."
              onPlaceSelected={(place) => {
                setPickedCenter({ lat: place.lat, lng: place.lng });
                if (!zoneName) {
                  setZoneName(place.label.split(',')[0].slice(0, 60));
                }
              }}
            />

            <div>
              <label htmlFor="zone-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Zone Name
              </label>
              <input
                id="zone-name"
                type="text"
                value={zoneName}
                onChange={(e) => setZoneName(e.target.value)}
                placeholder="e.g., Anna University Campus"
                maxLength={80}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="zone-cat" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Category
                </label>
                <select
                  id="zone-cat"
                  value={zoneCategory}
                  onChange={(e) => setZoneCategory(e.target.value as SafeZoneCategory)}
                  className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
                >
                  <option value="home">Home</option>
                  <option value="college">College</option>
                  <option value="school">School</option>
                  <option value="office">Office</option>
                  <option value="hospital">Hospital</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
              <div>
                <label htmlFor="zone-radius" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Radius ({zoneRadius}m)
                </label>
                <input
                  id="zone-radius"
                  type="range"
                  min={100}
                  max={2000}
                  step={50}
                  value={zoneRadius}
                  onChange={(e) => setZoneRadius(Number(e.target.value))}
                  className="w-full mt-2 accent-[#0EA5E9]"
                />
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyArrival}
                  onChange={(e) => setNotifyArrival(e.target.checked)}
                  className="rounded text-[#2563EB]"
                />
                Arrival alert
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyDeparture}
                  onChange={(e) => setNotifyDeparture(e.target.checked)}
                  className="rounded text-[#2563EB]"
                />
                Departure alert
              </label>
            </div>

            {pickedCenter && (
              <p className="text-[11px] font-mono text-[#0EA5E9]">
                Pin set: {formatCoords(pickedCenter.lat, pickedCenter.lng)}
              </p>
            )}

            {zoneError && (
              <p className="text-xs text-[#DC2626]">{zoneError}</p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl ts-btn-primary text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Save Safe Zone
            </button>
          </form>

          {/* Saved Safe Zones */}
          <div className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-5 space-y-3">
            <h3 className="font-display text-sm font-bold">
              {isTa
                ? `கட்டமைக்கப்பட்ட பாதுகாப்பு மண்டலங்கள் (${safeZones.length})`
                : `Configured Safe Zones (${safeZones.length})`}
            </h3>
            {zoneListError && (
              <p role="alert" className="text-xs text-[#DC2626] bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg px-3 py-2">
                {zoneListError}
              </p>
            )}
            {safeZones.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                No safe zones yet. Click on the map or search an address above to add Home, College, or Office.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-sky-900/40">
                {safeZones.map((zone) => {
                  const hasAlerts = zone.notifyArrival || zone.notifyDeparture;
                  const isUpdating = updatingZoneId === zone.id;
                  const alertStatusLabel = !hasAlerts
                    ? isTa
                      ? 'அறிவிப்புகள் ஒலியடக்கப்பட்டது'
                      : 'Notifications muted'
                    : zone.notifyArrival && zone.notifyDeparture
                    ? isTa
                      ? 'அறிவிப்புகள் இயக்கத்தில்'
                      : 'Alerts enabled'
                    : zone.notifyArrival
                    ? isTa
                      ? 'வருகை மட்டும்'
                      : 'Arrival alerts only'
                    : isTa
                    ? 'புறப்பாடு மட்டும்'
                    : 'Departure alerts only';

                  return (
                    <div key={zone.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{zone.name}</p>
                        <p className="text-xs text-[#64748B] dark:text-slate-400 capitalize">
                          {zone.category} · <span className="tabular-nums">{zone.radiusMeters}m</span> ·{' '}
                          {zone.lastInsideState === 'inside'
                            ? isTa
                              ? 'மண்டலத்திற்குள்'
                              : 'Inside zone'
                            : zone.lastInsideState === 'outside'
                            ? isTa
                              ? 'வெளியே'
                              : 'Outside'
                            : isTa
                            ? 'GPS காத்திருப்பு'
                            : 'Awaiting GPS'}
                        </p>
                        <p
                          className={`text-[11px] mt-0.5 font-medium ${
                            hasAlerts
                              ? 'text-[#0284C7] dark:text-[#38BDF8]'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {alertStatusLabel}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isUpdating}
                          onClick={() => void handleToggleZoneNotifications(zone)}
                          aria-pressed={hasAlerts}
                          aria-label={
                            hasAlerts
                              ? isTa
                                ? `${zone.name} அறிவிப்புகளை ஒலியடக்கு`
                                : `Mute notifications for ${zone.name}`
                              : isTa
                              ? `${zone.name} அறிவிப்புகளை இயக்கு`
                              : `Enable notifications for ${zone.name}`
                          }
                          title={
                            hasAlerts
                              ? isTa
                                ? 'அறிவிப்புகளை ஒலியடக்க கிளிக் செய்யவும்'
                                : 'Click to mute arrival & departure notifications'
                              : isTa
                              ? 'அறிவிப்புகளை இயக்க கிளிக் செய்யவும்'
                              : 'Click to enable arrival & departure notifications'
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                            hasAlerts
                              ? 'bg-sky-50 dark:bg-sky-950/40 text-[#0284C7] dark:text-[#38BDF8] hover:bg-sky-100 dark:hover:bg-sky-900/50'
                              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                          }`}
                        >
                          {hasAlerts ? (
                            <Bell className="w-3.5 h-3.5" />
                          ) : (
                            <BellOff className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {hasAlerts
                              ? isTa
                                ? 'ஒலி'
                                : 'Alerts'
                              : isTa
                              ? 'அமைதி'
                              : 'Muted'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={isUpdating}
                          onClick={() => void handleToggleZoneEnabled(zone)}
                          aria-pressed={zone.isEnabled}
                          aria-label={
                            zone.isEnabled
                              ? `Disable tracking for ${zone.name}`
                              : `Enable tracking for ${zone.name}`
                          }
                          className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                            zone.isEnabled
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-[#16A34A]'
                              : 'bg-slate-100 dark:bg-[#081028] text-slate-500'
                          }`}
                        >
                          {zone.isEnabled ? 'On' : 'Off'}
                        </button>
                        <button
                          type="button"
                          disabled={isUpdating}
                          onClick={() => setPendingDeleteZone(zone)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-[#DC2626] cursor-pointer disabled:opacity-50"
                          aria-label={`Delete ${zone.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="text-[11px] text-[#64748B] dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-sky-900/40 flex items-start gap-1.5">
              <BellRing className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#0EA5E9]" />
              <span>
                Geofence evaluation runs while TrustSphere has active GPS access; background restrictions or battery saver modes on mobile OSes can delay arrival/departure checks.
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Entry/Exit History Log */}
      <SafeZoneHistoryLog
        events={safeZoneHistory}
        safeZones={safeZones}
        language={language}
        onFocusCoords={(coords) => setFocusCoords(coords)}
        onClearHistory={() => clearSafeZoneHistory(safeZoneHistory)}
      />

      {/* Sharing History Snapshot */}
      {myMember && (
        <div className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <MapPin className="w-5 h-5 text-[#0EA5E9]" />
            <div>
              <p className="text-sm font-semibold">
                Your Sharing Session: {myMember.sharingEnabled ? `Active (${myMember.sharingDuration})` : 'Stopped'}
              </p>
              <p className="text-xs text-[#64748B] dark:text-slate-400 tabular-nums">
                Last position update: {formatRelativeTime(myMember.locationUpdatedAt)}
                {deviceBattery
                  ? ` · Battery: ${formatBatteryStatus(deviceBattery.level, deviceBattery.charging)}`
                  : typeof myMember.batteryLevel === 'number'
                  ? ` · Battery: ${formatBatteryStatus(myMember.batteryLevel, myMember.batteryCharging)}`
                  : ''}
              </p>
            </div>
          </div>
          {activeGroup && (
            <span className="text-xs text-[#64748B] dark:text-slate-400">
              Visible to members of {activeGroup.groupName} only
            </span>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteZone)}
        title="Delete Safe Zone?"
        description={`Remove "${pendingDeleteZone?.name}"? Arrival and departure alerts for this location will stop.`}
        confirmLabel="Delete Zone"
        tone="danger"
        onConfirm={() => {
          if (pendingDeleteZone) {
            const zoneToDelete = pendingDeleteZone;
            setPendingDeleteZone(null);
            setZoneListError(null);
            void deleteSafeZone(zoneToDelete.id).catch((err: unknown) => {
              setZoneListError(
                err instanceof Error ? err.message : 'Failed to delete Safe Zone.'
              );
            });
          }
        }}
        onCancel={() => setPendingDeleteZone(null)}
      />
    </div>
  );
};
