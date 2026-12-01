import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { MapPin, Search, X } from 'lucide-react';

export interface SelectedPlaceResult {
  label: string;
  lat: number;
  lng: number;
}

interface PlaceAutocompleteInputProps {
  value: string;
  onChange: (val: string) => void;
  onPlaceSelected: (place: SelectedPlaceResult) => void;
  placeholder?: string;
  label?: string;
  id?: string;
  locationBias?: { lat: number; lng: number } | null;
}

export const PlaceAutocompleteInput: React.FC<PlaceAutocompleteInputProps> = ({
  value,
  onChange,
  onPlaceSelected,
  placeholder = 'Search place or address...',
  label,
  id,
  locationBias = null,
}) => {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    if (!placesLib) return;
    const trimmed = value.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setSearchError(null);
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        setIsLoading(true);
        setSearchError(null);
        const res = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: trimmed,
          sessionToken: sessionTokenRef.current,
          ...(locationBias
            ? {
                locationBias: {
                  center: { lat: locationBias.lat, lng: locationBias.lng },
                  radius: 15000,
                },
              }
            : {}),
        });
        setSuggestions(res.suggestions || []);
        setIsOpen(true);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT') || msg.includes('429')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSearchError('Autocomplete unavailable. You can still type the address manually.');
        setSuggestions([]);
      } finally {
        setIsLoading(false);
      }
    }, 280);

    return () => window.clearTimeout(timer);
  }, [placesLib, value, locationBias?.lat, locationBias?.lng]);

  const handleSelect = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!suggestion.placePrediction) return;
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location'],
        });
        const labelText =
          place.formattedAddress ||
          place.displayName ||
          suggestion.placePrediction.text.text;
        const loc = place.location;
        onChange(labelText);
        setIsOpen(false);
        setSuggestions([]);
        sessionTokenRef.current = null;
        if (loc) {
          onPlaceSelected({
            label: labelText,
            lat: loc.lat(),
            lng: loc.lng(),
          });
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT') || msg.includes('429')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSearchError('Could not resolve coordinates for the selected place.');
      }
    },
    [onChange, onPlaceSelected]
  );

  return (
    <div className="relative min-w-0">
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center min-w-0">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          onFocus={() => {
            if (suggestions.length > 0) setIsOpen(true);
          }}
          placeholder={placeholder}
          className="w-full pl-10 pr-9 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028] text-[#0F172A] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#0EA5E9]"
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setSuggestions([]);
              setIsOpen(false);
            }}
            className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            aria-label="Clear search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {isLoading && (
        <p className="mt-1 text-xs text-slate-500">Searching places...</p>
      )}
      {searchError && (
        <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">{searchError}</p>
      )}

      {isOpen && suggestions.length > 0 && (
        <ul className="absolute z-40 mt-1.5 w-full bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-xl shadow-lg max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-sky-900/40">
          {suggestions.map((s, idx) => (
            <li key={idx}>
              <button
                type="button"
                onClick={() => void handleSelect(s)}
                className="w-full text-left px-3.5 py-2.5 text-sm hover:bg-slate-50 dark:hover:bg-sky-950/40 flex items-start gap-2.5 cursor-pointer"
              >
                <MapPin className="w-4 h-4 text-[#0EA5E9] shrink-0 mt-0.5" />
                <span className="text-slate-800 dark:text-slate-200 line-clamp-2">
                  {s.placePrediction?.text.text}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
