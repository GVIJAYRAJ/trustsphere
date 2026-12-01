import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import {
  Building2,
  Cross,
  ExternalLink,
  LocateFixed,
  MapPin,
  Search,
  Shield,
  ShieldPlus,
  Star,
  TrainFront,
  X,
} from 'lucide-react';
import { haversineMeters } from '../../lib/geo';
import type { LanguageCode } from '../../types/safecircle';

export interface PoiSearchResult {
  id: string;
  name: string;
  address: string;
  categoryLabel?: string;
  primaryType?: string;
  rating?: number | null;
  lat: number;
  lng: number;
  distanceMeters?: number;
  googleMapsURI?: string | null;
}

interface PoiSearchBarProps {
  searchAnchor: { lat: number; lng: number };
  hasUserGps: boolean;
  language: LanguageCode;
  results: PoiSearchResult[];
  selectedPoiId: string | null;
  onResultsChange: (results: PoiSearchResult[]) => void;
  onSelectPoi: (poi: PoiSearchResult) => void;
  onUseAsSafeZone: (poi: PoiSearchResult) => void;
  onClear: () => void;
  onRequestGps: () => void;
}

const QUICK_POI_CATEGORIES: Array<{
  id: string;
  type: string;
  labelEn: string;
  labelTa: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'hospital',
    type: 'hospital',
    labelEn: 'Hospitals',
    labelTa: 'மருத்துவமனைகள்',
    icon: <Cross className="w-3.5 h-3.5 text-[#DC2626]" />,
  },
  {
    id: 'police',
    type: 'police',
    labelEn: 'Police',
    labelTa: 'காவல் நிலையம்',
    icon: <Shield className="w-3.5 h-3.5 text-[#2563EB]" />,
  },
  {
    id: 'pharmacy',
    type: 'pharmacy',
    labelEn: 'Pharmacies',
    labelTa: 'மருந்தகங்கள்',
    icon: <Building2 className="w-3.5 h-3.5 text-[#16A34A]" />,
  },
  {
    id: 'transit',
    type: 'transit_station',
    labelEn: 'Transit',
    labelTa: 'போக்குவரத்து',
    icon: <TrainFront className="w-3.5 h-3.5 text-[#0284C7]" />,
  },
];

function formatDistanceLabel(meters?: number): string {
  if (typeof meters !== 'number' || Number.isNaN(meters)) return '';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('429')
  );
}

function mapPlaceToPoi(
  place: google.maps.places.Place,
  anchor: { lat: number; lng: number },
  fallbackPrimaryType?: string
): PoiSearchResult | null {
  const loc = place.location;
  if (!loc) return null;
  const lat = loc.lat();
  const lng = loc.lng();
  return {
    id: place.id || `${lat.toFixed(6)},${lng.toFixed(6)}`,
    name: place.displayName || place.formattedAddress || 'Point of Interest',
    address: place.formattedAddress || place.shortFormattedAddress || '',
    categoryLabel: place.primaryTypeDisplayName || undefined,
    primaryType: place.primaryType || fallbackPrimaryType,
    rating: typeof place.rating === 'number' ? place.rating : null,
    lat,
    lng,
    distanceMeters: haversineMeters(anchor.lat, anchor.lng, lat, lng),
    googleMapsURI: place.googleMapsURI || null,
  };
}

export const PoiSearchBar: React.FC<PoiSearchBarProps> = ({
  searchAnchor,
  hasUserGps,
  language,
  results,
  selectedPoiId,
  onResultsChange,
  onSelectPoi,
  onUseAsSafeZone,
  onClear,
  onRequestGps,
}) => {
  const isTa = language === 'ta';
  const placesLib = useMapsLibrary('places');

  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emptyNotice, setEmptyNotice] = useState<string | null>(null);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close autocomplete dropdown on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Fetch location-biased autocomplete suggestions using Places API (New)
  useEffect(() => {
    if (!placesLib) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const res = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: trimmed,
          sessionToken: sessionTokenRef.current,
          locationBias: {
            center: { lat: searchAnchor.lat, lng: searchAnchor.lng },
            radius: 10000,
          },
          origin: { lat: searchAnchor.lat, lng: searchAnchor.lng },
          language,
        });
        setSuggestions(res.suggestions || []);
      } catch (err: unknown) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSuggestions([]);
      }
    }, 260);

    return () => window.clearTimeout(timer);
  }, [placesLib, query, searchAnchor.lat, searchAnchor.lng, language]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!suggestion.placePrediction) return;
      setSearching(true);
      setError(null);
      setEmptyNotice(null);
      setActiveCategory(null);
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'primaryTypeDisplayName',
            'primaryType',
            'rating',
            'googleMapsURI',
          ],
        });
        sessionTokenRef.current = null;
        setDropdownOpen(false);
        setSuggestions([]);

        const mapped = mapPlaceToPoi(place, searchAnchor);
        if (mapped) {
          setQuery(mapped.name);
          onResultsChange([mapped]);
          onSelectPoi(mapped);
        }
      } catch (err: unknown) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setError('Unable to load place details. Please try searching again.');
      } finally {
        setSearching(false);
      }
    },
    [onResultsChange, onSelectPoi, searchAnchor]
  );

  const handleTextSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    if (!placesLib) {
      setError('Google Places is still loading or unavailable without an API key.');
      return;
    }

    setSearching(true);
    setError(null);
    setEmptyNotice(null);
    setDropdownOpen(false);
    setActiveCategory(null);
    sessionTokenRef.current = null;

    try {
      const { places } = await placesLib.Place.searchByText({
        textQuery: trimmed,
        fields: [
          'id',
          'displayName',
          'formattedAddress',
          'location',
          'primaryTypeDisplayName',
          'primaryType',
          'rating',
          'googleMapsURI',
        ],
        locationBias: {
          center: { lat: searchAnchor.lat, lng: searchAnchor.lng },
          radius: 5000,
        },
        maxResultCount: 8,
        language,
        internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
      });

      const mapped = (places || [])
        .map((p) => mapPlaceToPoi(p, searchAnchor))
        .filter((x): x is PoiSearchResult => Boolean(x))
        .sort((a, b) => (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0));

      onResultsChange(mapped);
      if (mapped.length > 0) {
        onSelectPoi(mapped[0]);
      } else {
        setEmptyNotice(`No nearby points of interest matched "${trimmed}".`);
      }
    } catch (err: unknown) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setError('Place search failed. Please verify network connectivity or API quota.');
    } finally {
      setSearching(false);
    }
  };

  const handleQuickNearby = async (cat: (typeof QUICK_POI_CATEGORIES)[number]) => {
    if (!placesLib) {
      setError('Google Places is still loading or unavailable without an API key.');
      return;
    }

    setSearching(true);
    setError(null);
    setEmptyNotice(null);
    setDropdownOpen(false);
    setActiveCategory(cat.id);
    setQuery(isTa ? cat.labelTa : cat.labelEn);

    try {
      const { places } = await placesLib.Place.searchNearby({
        fields: [
          'id',
          'displayName',
          'formattedAddress',
          'location',
          'primaryTypeDisplayName',
          'primaryType',
          'rating',
          'googleMapsURI',
        ],
        locationRestriction: {
          center: { lat: searchAnchor.lat, lng: searchAnchor.lng },
          radius: 5000,
        },
        includedPrimaryTypes: [cat.type],
        maxResultCount: 8,
        rankPreference:
          placesLib.SearchNearbyRankPreference?.DISTANCE ?? ('DISTANCE' as google.maps.places.SearchNearbyRankPreference),
        language,
        internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
      });

      const mapped = (places || [])
        .map((p) => mapPlaceToPoi(p, searchAnchor, cat.type))
        .filter((x): x is PoiSearchResult => Boolean(x))
        .sort((a, b) => (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0));

      onResultsChange(mapped);
      if (mapped.length > 0) {
        onSelectPoi(mapped[0]);
      } else {
        setEmptyNotice(`No ${cat.labelEn.toLowerCase()} found within 5 km.`);
      }
    } catch (err: unknown) {
      if (isQuotaError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setError('Nearby search failed. Please check your network or Google Places API quota.');
    } finally {
      setSearching(false);
    }
  };

  const handleClearAll = () => {
    setQuery('');
    setActiveCategory(null);
    setSuggestions([]);
    setDropdownOpen(false);
    setError(null);
    setEmptyNotice(null);
    sessionTokenRef.current = null;
    onClear();
  };

  return (
    <div
      ref={containerRef}
      className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor="map-poi-search"
          className="text-xs font-semibold text-[#0F172A] dark:text-slate-100 flex items-center gap-1.5"
        >
          <Search className="w-3.5 h-3.5 text-[#2563EB]" />
          <span>
            {isTa
              ? 'அருகிலுள்ள இடங்களைத் தேடுங்கள் (Google Places)'
              : 'Find Nearby Points of Interest (Google Places)'}
          </span>
        </label>

        {hasUserGps ? (
          <span className="text-[11px] font-medium text-[#16A34A] flex items-center gap-1">
            <LocateFixed className="w-3 h-3" />
            {isTa ? 'உங்கள் GPS அருகில்' : 'Biased to your GPS position'}
          </span>
        ) : (
          <button
            type="button"
            onClick={onRequestGps}
            className="text-[11px] font-semibold text-[#2563EB] hover:underline flex items-center gap-1 cursor-pointer"
          >
            <LocateFixed className="w-3 h-3" />
            {isTa ? 'அருகிலுள்ள இடங்களுக்கு GPS-ஐ இயக்கவும்' : 'Enable GPS to search near you'}
          </button>
        )}
      </div>

      {/* Search Form + Autocomplete Dropdown */}
      <form onSubmit={(e) => void handleTextSearch(e)} className="relative flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="map-poi-search"
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveCategory(null);
              setDropdownOpen(true);
            }}
            onFocus={() => {
              if (suggestions.length > 0) setDropdownOpen(true);
            }}
            placeholder={
              isTa
                ? 'மருத்துவமனை, காவல் நிலையம், மருந்தகம், பஸ் நிறுத்தம்...'
                : 'Search hospitals, police stations, pharmacies, ATMs, cafes...'
            }
            className="w-full pl-10 pr-9 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028] text-[#0F172A] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0EA5E9]"
          />
          {query && (
            <button
              type="button"
              onClick={handleClearAll}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              aria-label="Clear place search"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {dropdownOpen && suggestions.length > 0 && (
            <ul className="absolute z-40 left-0 right-0 mt-1.5 bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-xl shadow-lg max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-sky-900/40">
              {suggestions.map((s, idx) => {
                const pred = s.placePrediction;
                if (!pred) return null;
                const distLabel = formatDistanceLabel(pred.distanceMeters ?? undefined);
                return (
                  <li key={pred.placeId || idx}>
                    <button
                      type="button"
                      onClick={() => void handleSelectSuggestion(s)}
                      className="w-full text-left px-3.5 py-2.5 text-xs hover:bg-slate-50 dark:hover:bg-sky-950/40 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <span className="flex items-start gap-2.5 min-w-0">
                        <MapPin className="w-4 h-4 text-[#0EA5E9] shrink-0 mt-0.5" />
                        <span className="text-slate-800 dark:text-slate-200 line-clamp-2 font-medium">
                          {pred.text.text}
                        </span>
                      </span>
                      {distLabel && (
                        <span className="text-[11px] font-mono tabular-nums text-[#64748B] shrink-0">
                          {distLabel}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <button
          type="submit"
          disabled={searching || !query.trim()}
          className="px-3 sm:px-4 py-2.5 rounded-xl ts-btn-primary text-white text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
        >
          {searching ? (isTa ? 'தேடுகிறது...' : 'Searching...') : isTa ? 'தேடு' : 'Search'}
        </button>
      </form>

      {/* Quick Nearby Safety POI Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {QUICK_POI_CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                disabled={searching}
                onClick={() => void handleQuickNearby(cat)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  active
                    ? 'border-[#0EA5E9] bg-[#EFF6FF] dark:bg-sky-950/60 text-[#2563EB] dark:text-[#38BDF8]'
                    : 'border-slate-200 dark:border-sky-900/50 bg-slate-50 dark:bg-[#081028] hover:border-[#0EA5E9] text-slate-700 dark:text-slate-200'
                }`}
              >
                {cat.icon}
                <span>{isTa ? cat.labelTa : cat.labelEn}</span>
              </button>
            );
          })}
        </div>

        {results.length > 0 && (
          <button
            type="button"
            onClick={handleClearAll}
            className="text-xs font-semibold text-[#64748B] hover:text-[#DC2626] cursor-pointer"
          >
            {isTa ? 'முடிவுகளை அழி' : `Clear ${results.length} POI pins`}
          </button>
        )}
      </div>

      {error && (
        <p className="text-xs text-[#DC2626] dark:text-red-400">{error}</p>
      )}
      {emptyNotice && (
        <p className="text-xs text-[#64748B] dark:text-slate-400">{emptyNotice}</p>
      )}

      {/* Found Nearby POIs List */}
      {results.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 max-h-56 overflow-y-auto">
          {results.map((poi) => {
            const selected = poi.id === selectedPoiId;
            const distText = formatDistanceLabel(poi.distanceMeters);
            return (
              <div
                key={poi.id}
                className={`p-3 rounded-xl border transition-colors flex flex-col justify-between gap-2 ${
                  selected
                    ? 'border-[#0EA5E9] bg-[#EFF6FF]/70 dark:bg-sky-950/50'
                    : 'border-slate-200 dark:border-sky-900/50 bg-slate-50/70 dark:bg-[#081028] hover:border-[#0EA5E9]/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectPoi(poi)}
                  className="text-left space-y-1 cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-bold text-[#0F172A] dark:text-slate-100 line-clamp-1">
                      {poi.name}
                    </p>
                    {distText && (
                      <span className="text-[11px] font-mono font-semibold text-[#0EA5E9] tabular-nums shrink-0">
                        {distText}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#64748B] dark:text-slate-400 line-clamp-1">
                    {poi.categoryLabel ? `${poi.categoryLabel} · ` : ''}
                    {poi.address}
                  </p>
                </button>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-sky-900/40">
                  <div className="flex items-center gap-2 text-[11px] text-[#64748B]">
                    {typeof poi.rating === 'number' && (
                      <span className="inline-flex items-center gap-0.5 font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                        <Star className="w-3 h-3 fill-current" />
                        {poi.rating.toFixed(1)}
                      </span>
                    )}
                    {poi.googleMapsURI && (
                      <a
                        href={poi.googleMapsURI}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 text-[#2563EB] hover:underline font-medium"
                      >
                        Maps <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onUseAsSafeZone(poi)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    <ShieldPlus className="w-3 h-3" />
                    Safe Zone
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
