import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Navigation,
  Sparkles,
  Square,
  TrafficCone,
} from 'lucide-react';
import type {
  FamilyGroup,
  FamilyMember,
  Journey,
  LanguageCode,
  SafeZone,
  UserProfile,
} from '../../types/safecircle';
import { PlaceAutocompleteInput } from '../maps/PlaceAutocompleteInput';
import { SafeCircleMap } from '../maps/SafeCircleMap';
import { createJourney, updateJourneyStatus } from '../../lib/firestoreService';

interface JourneyViewProps {
  profile: UserProfile;
  language: LanguageCode;
  activeGroup: FamilyGroup | null;
  members: FamilyMember[];
  journeys: Journey[];
  safeZones: SafeZone[];
  currentCoords: { lat: number; lng: number; accuracy?: number } | null;
  onRequestGps?: () => void;
}

export const JourneyView: React.FC<JourneyViewProps> = ({
  profile,
  language,
  activeGroup,
  members,
  journeys,
  safeZones,
  currentCoords,
  onRequestGps,
}) => {
  const isTa = language === 'ta';
  const [startLabel, setStartLabel] = useState('');
  const [startCoords, setStartCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [destLabel, setDestLabel] = useState('');
  const [destCoords, setDestCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [etaMinutes, setEtaMinutes] = useState(45);
  const [notes, setNotes] = useState('');
  const [routeSummary, setRouteSummary] = useState<{
    distanceMeters: number;
    durationMillis: number;
  } | null>(null);

  const [checklist, setChecklist] = useState<string[]>([]);
  const [checklistReminder, setChecklistReminder] = useState('');
  const [checklistLoading, setChecklistLoading] = useState(false);

  const [locatingGps, setLocatingGps] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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

  const activeJourney = journeys.find(
    (j) => j.userId === profile.uid && (j.status === 'active' || j.status === 'overdue')
  );

  const handleUseCurrentGps = async () => {
    setError(null);
    onRequestGps?.();
    if (currentCoords) {
      setStartCoords({ lat: currentCoords.lat, lng: currentCoords.lng });
      setStartLabel(
        `Current GPS (${currentCoords.lat.toFixed(4)}, ${currentCoords.lng.toFixed(4)})`
      );
      return;
    }

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setError('Location services are unavailable on this device or browser.');
      return;
    }

    setLocatingGps(true);
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 15000,
        });
      });
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      setStartCoords({ lat, lng });
      setStartLabel(`Current GPS (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
    } catch (err: unknown) {
      const geoErr = err as { code?: number } | undefined;
      if (geoErr?.code === 1) {
        setError(
          isTa
            ? 'உலாவியில் GPS இருப்பிட அனுமதி மறுக்கப்பட்டது. தள அமைப்புகளில் அனுமதியை இயக்கவும்.'
            : 'Location permission was denied. Allow browser location access in site settings and try again.'
        );
      } else {
        setError(
          isTa
            ? 'சாதனத்தின் GPS சிக்னலைப் பெற முடியவில்லை. மீண்டும் முயற்சிக்கவும்.'
            : 'Unable to acquire device GPS fix right now. Ensure location/GPS is turned on and retry.'
        );
      }
    } finally {
      setLocatingGps(false);
    }
  };

  const handleGenerateChecklist = async () => {
    if (!destLabel.trim()) return;
    setChecklistLoading(true);
    try {
      const res = await fetch('/api/ai/safety-checklist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          destination: destLabel.trim(),
          notes: notes.trim(),
          language,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setChecklist(Array.isArray(data.checklist) ? data.checklist : []);
        setChecklistReminder(data.reminder || '');
      }
    } catch {
      // ignore optional checklist error
    } finally {
      setChecklistLoading(false);
    }
  };

  const handleStartJourney = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startLabel.trim() || !destLabel.trim()) {
      setError('Please enter both starting location and destination.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const expectedArrivalAt = Date.now() + etaMinutes * 60 * 1000;
      await createJourney({
        userId: profile.uid,
        userName: profile.fullName,
        groupId: activeGroup?.id || '',
        viewerUids: activeGroup?.memberUids || [profile.uid],
        startLabel,
        destinationLabel: destLabel,
        startLat: startCoords?.lat ?? currentCoords?.lat,
        startLng: startCoords?.lng ?? currentCoords?.lng,
        destLat: destCoords?.lat,
        destLng: destCoords?.lng,
        expectedArrivalAt,
        notes,
      });
      setStartLabel('');
      setDestLabel('');
      setNotes('');
      setChecklist([]);
      setChecklistReminder('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to start journey.');
    } finally {
      setBusy(false);
    }
  };

  const previewOrigin = activeJourney
    ? typeof activeJourney.startLat === 'number' && typeof activeJourney.startLng === 'number'
      ? { lat: activeJourney.startLat, lng: activeJourney.startLng }
      : currentCoords
    : startCoords || currentCoords;

  const previewDest = activeJourney
    ? typeof activeJourney.destLat === 'number' && typeof activeJourney.destLng === 'number'
      ? { lat: activeJourney.destLat, lng: activeJourney.destLng }
      : null
    : destCoords;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">
          {isTa ? 'பாதுகாப்பான பயணக் கண்காணிப்பு' : 'Safe Journey Tracker'}
        </h1>
        <p className="text-sm text-[#64748B] dark:text-slate-400">
          {isTa
            ? 'உங்கள் இலக்கு மற்றும் வருகை நேரத்தைப் பதிவு செய்து குடும்பத்திற்குத் தெரிவிக்கவும்.'
            : 'Plan a trip with Google Maps route preview, set your expected arrival time, and confirm safe arrival.'}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Active Journey OR Start Journey Form */}
        <div className="lg:col-span-5 min-w-0 space-y-5">
          {activeJourney ? (
            <div className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span
                    className={`text-xs font-semibold ${
                      activeJourney.status === 'overdue'
                        ? 'text-[#F59E0B]'
                        : 'text-[#0EA5E9]'
                    }`}
                  >
                    {activeJourney.status === 'overdue' ? 'Overdue Check-In' : 'Active Journey'}
                  </span>
                  <h2 className="font-display text-lg font-bold mt-0.5">
                    {activeJourney.destinationLabel}
                  </h2>
                  <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                    From: {activeJourney.startLabel}
                  </p>
                </div>
                <Clock className="w-5 h-5 text-[#0EA5E9] shrink-0" />
              </div>

              {activeJourney.status === 'overdue' && (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Your expected arrival time has passed. Please confirm safe arrival or end the journey. (Note: a missed check-in does not automatically indicate danger.)
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-3 border-y border-slate-100 dark:border-sky-900/40 text-xs">
                <div>
                  <span className="text-[#64748B] dark:text-slate-400">Expected Arrival</span>
                  <p className="font-mono font-semibold text-sm mt-0.5 tabular-nums">
                    {new Date(activeJourney.expectedArrivalAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
                <div>
                  <span className="text-[#64748B] dark:text-slate-400">Route Estimate</span>
                  <p className="font-mono font-semibold text-sm mt-0.5 tabular-nums">
                    {routeSummary
                      ? `${(routeSummary.distanceMeters / 1000).toFixed(1)} km · ${Math.round(
                          routeSummary.durationMillis / 60000
                        )}m`
                      : 'Tracking active'}
                  </p>
                </div>
              </div>

              {activeJourney.notes && (
                <p className="text-xs text-[#64748B] dark:text-slate-300">
                  Notes: {activeJourney.notes}
                </p>
              )}

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    void updateJourneyStatus({ journey: activeJourney, status: 'arrived' })
                  }
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#16A34A] hover:bg-green-700 text-white text-sm font-semibold cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Confirm Safe Arrival
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void updateJourneyStatus({ journey: activeJourney, status: 'ended' })
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-sky-900/50 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-sky-950/40 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  End
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={(e) => void handleStartJourney(e)}
              className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4"
            >
              <div className="flex items-center gap-2">
                <Navigation className="w-5 h-5 text-[#0EA5E9]" />
                <h2 className="font-display text-lg font-bold">Start a Safe Journey</h2>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Starting Location
                  </span>
                  <button
                    type="button"
                    disabled={locatingGps}
                    onClick={() => void handleUseCurrentGps()}
                    className="text-xs font-semibold text-[#0EA5E9] hover:underline cursor-pointer disabled:opacity-60"
                  >
                    {locatingGps ? 'Locating GPS...' : 'Use Current GPS'}
                  </button>
                </div>
                <PlaceAutocompleteInput
                  id="journey-start"
                  value={startLabel}
                  onChange={setStartLabel}
                  locationBias={currentCoords}
                  placeholder="Enter starting address..."
                  onPlaceSelected={(p) => setStartCoords({ lat: p.lat, lng: p.lng })}
                />
              </div>

              <PlaceAutocompleteInput
                id="journey-dest"
                label="Destination"
                value={destLabel}
                onChange={setDestLabel}
                locationBias={currentCoords}
                placeholder="Search destination..."
                onPlaceSelected={(p) => setDestCoords({ lat: p.lat, lng: p.lng })}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="journey-eta" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Expected Arrival
                  </label>
                  <select
                    id="journey-eta"
                    value={etaMinutes}
                    onChange={(e) => setEtaMinutes(Number(e.target.value))}
                    className="w-full px-3 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
                  >
                    <option value={15}>In 15 mins</option>
                    <option value={30}>In 30 mins</option>
                    <option value={45}>In 45 mins</option>
                    <option value={60}>In 1 hour</option>
                    <option value={120}>In 2 hours</option>
                    <option value={240}>In 4 hours</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="journey-notes" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Mode / Notes
                  </label>
                  <input
                    id="journey-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g., Bus 21G, Cab"
                    maxLength={300}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-sky-900/50 bg-white dark:bg-[#081028]"
                  />
                </div>
              </div>

              {destLabel.trim() && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => void handleGenerateChecklist()}
                    disabled={checklistLoading}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0EA5E9] hover:underline cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {checklistLoading
                      ? 'Preparing fast safety checklist...'
                      : 'Generate Fast Pre-Journey Checklist (Gemini Flash Lite)'}
                  </button>
                  {checklist.length > 0 && (
                    <div className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-[#081028] border border-slate-200 dark:border-sky-900/50 space-y-1.5 text-xs">
                      {checklist.map((item, i) => (
                        <p key={i}>• {item}</p>
                      ))}
                      {checklistReminder && (
                        <p className="text-[11px] text-[#64748B] dark:text-slate-400 pt-1">
                          {checklistReminder}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {error && <p className="text-xs text-[#DC2626]">{error}</p>}

              <button
                type="submit"
                disabled={busy}
                className="w-full px-4 py-2.5 rounded-xl ts-btn-primary text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Starting Journey...' : 'Start Journey & Notify Circle'}
              </button>
            </form>
          )}
        </div>

        {/* Right: Route Map */}
        <div className="lg:col-span-7 min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 px-3.5 py-2">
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
              {isTa ? 'போக்குவரத்து நெரிசல்' : showTraffic ? 'Live Traffic: On' : 'Show Live Traffic'}
            </button>
            <span className="text-[11px] text-[#64748B] dark:text-slate-400">
              {showTraffic
                ? isTa
                  ? 'பச்சை சீரானது · மஞ்சள் மிதமானது · சிவப்பு அதிக நெரிசல்'
                  : 'Green Fast · Amber Moderate · Red Heavy Congestion'
                : isTa
                ? 'வழித்தட நெரிசலைக் காண இயக்கவும்'
                : 'Check road congestion along your route'}
            </span>
          </div>

          <SafeCircleMap
            currentCoords={currentCoords}
            currentUid={profile.uid}
            currentUserName={profile.fullName}
            currentUserPhotoURL={profile.photoURL}
            members={members}
            safeZones={safeZones}
            routeOrigin={previewOrigin}
            routeDestination={previewDest}
            onRouteComputed={setRouteSummary}
            showTraffic={showTraffic}
            heightClass="h-[300px] sm:h-[380px] lg:h-[460px]"
          />
          {routeSummary && (
            <div className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold">Google Maps Routes Preview</span>
              <span className="font-mono tabular-nums text-[#0EA5E9] font-semibold">
                {(routeSummary.distanceMeters / 1000).toFixed(2)} km ·{' '}
                {Math.max(1, Math.round(routeSummary.durationMillis / 60000))} mins estimated drive
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Journey History */}
      <section className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4">
        <h2 className="font-display text-lg font-bold">Journey History</h2>
        {journeys.length === 0 ? (
          <p className="text-xs text-[#64748B] dark:text-slate-400">
            No journeys recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-sky-900/50 text-xs text-[#64748B] dark:text-slate-400">
                  <th className="pb-3 font-semibold">Traveler</th>
                  <th className="pb-3 font-semibold">Route</th>
                  <th className="pb-3 font-semibold">Expected ETA</th>
                  <th className="pb-3 font-semibold text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-sky-900/40">
                {journeys.map((j) => (
                  <tr key={j.id} className="hover:bg-slate-50/70 dark:hover:bg-sky-950/30">
                    <td className="py-3 pr-4 font-medium whitespace-nowrap">{j.userName}</td>
                    <td className="py-3 pr-4">
                      <span className="font-medium">{j.startLabel}</span>
                      <span className="text-slate-400 mx-1.5">→</span>
                      <span className="font-medium">{j.destinationLabel}</span>
                    </td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-xs text-[#64748B] whitespace-nowrap">
                      {new Date(j.expectedArrivalAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold capitalize ${
                          j.status === 'arrived'
                            ? 'text-[#16A34A]'
                            : j.status === 'overdue'
                            ? 'text-[#F59E0B]'
                            : j.status === 'active'
                            ? 'text-[#0EA5E9]'
                            : 'text-[#64748B]'
                        }`}
                      >
                        {j.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
