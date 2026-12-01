import React from 'react';
import {
  AlertTriangle,
  Battery,
  BatteryCharging,
  BatteryWarning,
  Bot,
  Box,
  CheckCircle2,
  Compass,
  Flag,
  MapPin,
  Navigation,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Users,
} from 'lucide-react';
import type {
  AppRoute,
  FamilyGroup,
  FamilyMember,
  Journey,
  LanguageCode,
  LocationPermissionState,
  NotificationItem,
  SafeZone,
  SharingDuration,
  SosAlert,
  UserProfile,
} from '../../types/safecircle';
import {
  classifyLocationFreshness,
  formatBatteryStatus,
  formatCoords,
  formatRelativeTime,
  isLowBattery,
} from '../../lib/geo';
import { UI_COPY } from '../../lib/i18n';

interface DashboardViewProps {
  profile: UserProfile;
  language: LanguageCode;
  activeGroup: FamilyGroup | null;
  members: FamilyMember[];
  myMember: FamilyMember | null;
  activeJourney: Journey | null;
  recentJourneys: Journey[];
  safeZones: SafeZone[];
  emergencyContactsCount: number;
  activeSosAlerts: SosAlert[];
  notifications: NotificationItem[];
  currentCoords: { lat: number; lng: number; accuracy?: number } | null;
  locationUpdatedAt: number | null;
  permissionState: LocationPermissionState;
  deviceBattery?: { level: number; charging: boolean } | null;
  onNavigate: (route: AppRoute) => void;
  onToggleSharing: (enabled: boolean, duration: SharingDuration) => void;
  onRequestGps: () => void;
  onConfirmArrival: (journey: Journey) => void;
  onAcknowledgeSos: (alert: SosAlert) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  profile,
  language,
  activeGroup,
  members,
  myMember,
  activeJourney,
  recentJourneys,
  safeZones,
  emergencyContactsCount,
  activeSosAlerts,
  notifications,
  currentCoords,
  locationUpdatedAt,
  permissionState,
  deviceBattery,
  onNavigate,
  onToggleSharing,
  onRequestGps,
  onConfirmArrival,
  onAcknowledgeSos,
}) => {
  const isTa = language === 'ta';
  const copy = UI_COPY[language];

  const sharingEnabled = Boolean(myMember?.sharingEnabled);
  const freshness = classifyLocationFreshness(
    myMember?.locationUpdatedAt ?? locationUpdatedAt,
    sharingEnabled
  );

  const locationStatusLabel = (() => {
    if (permissionState === 'denied') return isTa ? 'அனுமதி மறுக்கப்பட்டது' : 'Permission Denied';
    if (permissionState === 'unavailable') return isTa ? 'GPS கிடைக்கவில்லை' : 'GPS Unavailable';
    if (!sharingEnabled) return isTa ? 'பகிர்வு நிறுத்தப்பட்டுள்ளது' : 'Sharing Off';
    if (freshness === 'live') return isTa ? 'நேரடி GPS செயலில்' : 'Live Sharing Active';
    if (freshness === 'stale') return isTa ? 'பழைய இருப்பிடம் (Stale)' : 'Stale Location Signal';
    return isTa ? 'GPS காத்திருக்கிறது' : 'Awaiting GPS Fix';
  })();

  const familySosCount = activeSosAlerts.filter((a) => a.status === 'active').length;

  const readinessChecks = [
    {
      id: 'circle',
      label: isTa ? 'குடும்ப வட்டம் இணைக்கப்பட்டது' : 'Family Circle connected',
      done: Boolean(activeGroup),
      actionLabel: isTa ? 'அமை' : 'Setup',
      onAction: () => onNavigate('family'),
    },
    {
      id: 'contacts',
      label: isTa ? 'அவசர தொடர்பு சேர்க்கப்பட்டது' : 'Emergency contact added',
      done: emergencyContactsCount >= 1,
      actionLabel: isTa ? 'சேர்' : 'Add',
      onAction: () => onNavigate('sos'),
    },
    {
      id: 'zones',
      label: isTa ? 'பாதுகாப்பு மண்டலம் செயலில்' : 'Safe Zone geofence active',
      done: safeZones.some((z) => z.isEnabled),
      actionLabel: isTa ? 'சேர்' : 'Add',
      onAction: () => onNavigate('map'),
    },
    {
      id: 'battery',
      label: isTa ? 'குறைந்த பேட்டரி எச்சரிக்கை' : 'Low-battery alert enabled',
      done: profile.notifyLowBattery !== false,
      actionLabel: isTa ? 'அமைப்புகள்' : 'Settings',
      onAction: () => onNavigate('profile'),
    },
    {
      id: 'gps',
      label: isTa ? 'சாதன GPS அனுமதி' : 'Device GPS permission granted',
      done: permissionState === 'granted',
      actionLabel: isTa ? 'இயக்கு' : 'Enable',
      onAction: onRequestGps,
    },
  ];
  const readinessCompleted = readinessChecks.filter((c) => c.done).length;
  const readinessPct = Math.round((readinessCompleted / readinessChecks.length) * 100);
  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - readinessPct / 100);

  return (
    <div className="space-y-6">
      {/* Active SOS Banner if any member has triggered SOS */}
      {activeSosAlerts.length > 0 && (
        <div className="rounded-2xl bg-red-50 dark:bg-red-950/45 border border-red-300 dark:border-red-800 p-5 space-y-3 shadow-[0_12px_32px_-12px_rgba(220,38,38,0.4)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="ts-sos-pulse-wrap rounded-xl shrink-0">
                <span className="ts-sos-ring rounded-xl" aria-hidden="true" />
                <span className="ts-sos-ring ts-sos-ring-delayed rounded-xl" aria-hidden="true" />
                <div className="relative w-10 h-10 rounded-xl bg-[#DC2626] text-white flex items-center justify-center ts-sos-core-active">
                  <Siren className="w-5 h-5" />
                </div>
              </div>
              <div>
                <h2 className="font-display text-base font-bold text-[#DC2626] dark:text-red-300">
                  {isTa ? 'அவசர SOS எச்சரிக்கை செயலில் உள்ளது' : 'Active Family SOS Alert'}
                </h2>
                <p className="text-xs text-red-700 dark:text-red-200">
                  {activeSosAlerts[0].userName}: {activeSosAlerts[0].message}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {activeSosAlerts[0].userId !== profile.uid &&
                !activeSosAlerts[0].acknowledgedBy.includes(profile.uid) && (
                  <button
                    type="button"
                    onClick={() => onAcknowledgeSos(activeSosAlerts[0])}
                    className="px-3.5 py-2 rounded-xl bg-[#DC2626] text-white text-xs font-semibold hover:bg-red-700 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Acknowledge Alert
                  </button>
                )}
              <button
                type="button"
                onClick={() => onNavigate('sos')}
                className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#0C1532] border border-red-200 dark:border-red-800 text-[#DC2626] dark:text-red-300 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Open SOS Panel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hero Welcome & Family Safety Overview */}
      <div className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl overflow-hidden shadow-sm">
        <div className="h-[3px] w-full sc-top-hairline" />
        <div className="p-4 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5 sm:gap-6">
            <div className="min-w-0 space-y-1.5">
              <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
                {activeGroup ? activeGroup.groupName : isTa ? 'குடும்ப வட்டம் இல்லை' : 'No Family Circle Selected'}
                {' · '}
                <span className="tabular-nums">{members.length}</span>{' '}
                {isTa ? 'உறுப்பினர்கள்' : members.length === 1 ? 'member' : 'members'}
                {' · '}
                <span className="tabular-nums">{safeZones.filter((z) => z.isEnabled).length}</span>{' '}
                {isTa ? 'பாதுகாப்பு மண்டலங்கள்' : 'active safe zones'}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance text-[#0F172A] dark:text-white">
                {isTa ? `வணக்கம், ${profile.fullName}` : `Welcome back, ${profile.fullName}`}
              </h1>
              <p className="text-sm text-[#64748B] dark:text-slate-300">
                {familySosCount > 0
                  ? `${familySosCount} active SOS alert requires attention.`
                  : activeJourney
                  ? isTa
                    ? `தற்போதைய பயணம்: ${activeJourney.destinationLabel}`
                    : `Active journey to ${activeJourney.destinationLabel}`
                  : copy.tagline}
              </p>
            </div>

          {/* Primary Quick Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('journeys')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl ts-btn-primary text-white text-sm font-semibold cursor-pointer whitespace-nowrap"
            >
              <Navigation className="w-4 h-4" />
              {copy.quickActions.startJourney}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('map')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-[#111D42] hover:bg-slate-200 dark:hover:bg-[#162759] text-[#0F172A] dark:text-slate-100 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <MapPin className="w-4 h-4 text-[#0EA5E9]" />
              {copy.quickActions.familyMap}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('scene3d')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#0EA5E9]/40 bg-blue-50/70 dark:bg-sky-950/45 hover:bg-blue-100/70 dark:hover:bg-sky-950/70 text-[#2563EB] dark:text-[#38BDF8] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Box className="w-4 h-4" />
              {copy.quickActions.open3dTwin}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('community')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-sky-900/50 hover:bg-slate-50 dark:hover:bg-[#111D42] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Flag className="w-4 h-4 text-[#0EA5E9]" />
              {copy.quickActions.reportIssue}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-sky-900/50 hover:bg-slate-50 dark:hover:bg-[#111D42] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Bot className="w-4 h-4 text-[#0EA5E9]" />
              {copy.quickActions.askAssistant}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('sos')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#DC2626] hover:bg-red-700 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Siren className="w-4 h-4" />
              {copy.quickActions.triggerSos}
            </button>
          </div>
        </div>

          {/* 4-column KPI Strip with hairline dividers */}
          <div className="mt-6 pt-6 border-t border-slate-100 dark:border-sky-900/40 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 lg:gap-0 lg:divide-x lg:divide-slate-100 dark:lg:divide-sky-900/40">
            <div className="space-y-1 lg:pr-5">
              <span className="text-xs text-[#64748B] dark:text-slate-400">
                {isTa ? 'குடும்ப பாதுகாப்பு நிலை' : 'Circle Status'}
              </span>
              <div className="flex items-center gap-2">
                {familySosCount > 0 ? (
                  <ShieldAlert className="w-4 h-4 text-[#DC2626]" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-[#16A34A]" />
                )}
                <span className="text-base font-bold">
                  {familySosCount > 0
                    ? 'Alert Active'
                    : activeGroup
                    ? 'All Members Nominal'
                    : 'Create or Join Circle'}
                </span>
              </div>
            </div>

            <div className="space-y-1 lg:px-5">
              <span className="text-xs text-[#64748B] dark:text-slate-400">
                {isTa ? 'நேரடி இருப்பிடப் பகிர்வு' : 'Location Sharing'}
              </span>
              <div className="flex items-center gap-2">
                <Radio
                  className={`w-4 h-4 ${
                    permissionState === 'denied'
                      ? 'text-[#DC2626]'
                      : sharingEnabled && freshness === 'live'
                      ? 'text-[#16A34A]'
                      : sharingEnabled
                      ? 'text-[#F59E0B]'
                      : 'text-slate-400'
                  }`}
                />
                <span className="text-base font-bold">{locationStatusLabel}</span>
              </div>
            </div>

            <div className="space-y-1 lg:px-5">
              <span className="text-xs text-[#64748B] dark:text-slate-400">
                {isTa ? 'தற்போதைய GPS & பேட்டரி' : 'Device Coordinates'}
              </span>
              <div className="text-sm font-mono tabular-nums font-medium text-[#0F172A] dark:text-slate-200 truncate">
                {currentCoords ? formatCoords(currentCoords.lat, currentCoords.lng) : 'Not acquired'}
              </div>
              {deviceBattery && (
                <p
                  className={`text-xs font-medium tabular-nums flex items-center gap-1 ${
                    isLowBattery(deviceBattery.level, deviceBattery.charging)
                      ? 'text-[#DC2626]'
                      : deviceBattery.charging
                      ? 'text-[#16A34A]'
                      : 'text-[#64748B] dark:text-slate-400'
                  }`}
                >
                  {deviceBattery.charging ? (
                    <BatteryCharging className="w-3.5 h-3.5" />
                  ) : isLowBattery(deviceBattery.level, deviceBattery.charging) ? (
                    <BatteryWarning className="w-3.5 h-3.5" />
                  ) : (
                    <Battery className="w-3.5 h-3.5" />
                  )}
                  <span>Battery: {formatBatteryStatus(deviceBattery.level, deviceBattery.charging)}</span>
                </p>
              )}
            </div>

            <div className="space-y-1 lg:pl-5">
              <span className="text-xs text-[#64748B] dark:text-slate-400">
                {isTa ? 'இணைந்த உறுப்பினர்கள்' : 'Connected Family'}
              </span>
              <div className="text-base font-bold tabular-nums">
                {members.filter((m) => m.sharingEnabled).length} / {members.length} sharing
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main 2-column Dashboard Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left column: Location Controls + Active Journey */}
        <div className="lg:col-span-7 min-w-0 space-y-6">
          {/* Consent-based GPS Control */}
          <section className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold">
                  {isTa ? 'உங்கள் நேரடி இருப்பிடப் பகிர்வு' : 'Live Location Sharing Control'}
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                  {activeGroup
                    ? isTa
                      ? `${activeGroup.groupName} உறுப்பினர்கள் உள்நுழைந்ததும் அல்லது வட்டத்தில் இணைந்ததும் உங்கள் நேரடி GPS இருப்பிடத்தை உடனுக்குடன் காண்பார்கள்.`
                      : `Live location auto-activates for verified members of ${activeGroup.groupName} upon login or joining. Pause or set a timer anytime.`
                    : isTa
                    ? 'இருப்பிடத்தைப் பகிர முதலில் குடும்ப வட்டத்தை உருவாக்கவும் அல்லது சேரவும்.'
                    : 'Create or join a Family Circle with an active Joining ID to share live GPS across members.'}
                </p>
              </div>
              {permissionState !== 'granted' && (
                <button
                  type="button"
                  onClick={onRequestGps}
                  className="px-3 py-1.5 rounded-lg bg-[#DBEAFE] dark:bg-sky-950/70 text-[#2563EB] dark:text-cyan-300 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Enable Device GPS
                </button>
              )}
            </div>

            {permissionState === 'denied' && (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Location permission was denied in your browser. Allow location access in browser site settings to share live coordinates or evaluate Safe Zones.
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: '15m', label: '15 mins' },
                  { id: '1h', label: '1 hour' },
                  { id: '4h', label: '4 hours' },
                  { id: 'manual', label: 'Until stopped' },
                ] as const
              ).map((opt) => {
                const active = sharingEnabled && myMember?.sharingDuration === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!activeGroup}
                    onClick={() => onToggleSharing(true, opt.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                      active
                        ? 'ts-btn-primary text-white'
                        : 'bg-slate-100 dark:bg-[#111D42] text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[#162759]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}

              {sharingEnabled && (
                <button
                  type="button"
                  onClick={() => onToggleSharing(false, 'off')}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-red-50 dark:bg-red-950/50 text-[#DC2626] dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950 transition-colors cursor-pointer"
                >
                  Stop Sharing
                </button>
              )}
            </div>

            {myMember?.sharingEnabled && myMember.sharingExpiresAt && (
              <p className="text-xs text-[#64748B] dark:text-slate-400 tabular-nums">
                Expires at {new Date(myMember.sharingExpiresAt).toLocaleTimeString()} · Last update{' '}
                {formatRelativeTime(myMember.locationUpdatedAt)}
              </p>
            )}
          </section>

          {/* Active Journey or Empty Prompt */}
          <section className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">
                {isTa ? 'தற்போதைய பயணம்' : 'Current Journey Status'}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('journeys')}
                className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
              >
                {activeJourney ? 'View Route' : 'Plan Journey'}
              </button>
            </div>

            {activeJourney ? (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <p className="text-xs text-[#64748B] dark:text-slate-400">
                      From {activeJourney.startLabel}
                    </p>
                    <p className="text-base font-bold mt-0.5">
                      To {activeJourney.destinationLabel}
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <span
                      className={`text-xs font-semibold ${
                        activeJourney.status === 'overdue'
                          ? 'text-[#F59E0B]'
                          : 'text-[#16A34A]'
                      }`}
                    >
                      {activeJourney.status === 'overdue' ? 'Overdue Check-In' : 'In Progress'}
                    </span>
                    <p className="text-xs text-[#64748B] dark:text-slate-400 tabular-nums mt-0.5">
                      ETA {new Date(activeJourney.expectedArrivalAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => onConfirmArrival(activeJourney)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#16A34A] hover:bg-green-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Confirm Safe Arrival
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('journeys')}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Open Tracker
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-2">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#DBEAFE] dark:bg-blue-950/50 text-[#2563EB] flex items-center justify-center shrink-0">
                    <Compass className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">No active journey right now</p>
                    <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                      Start a tracked journey before commuting or traveling alone so family gets timely check-in updates.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('journeys')}
                  className="px-4 py-2 rounded-xl bg-[#2563EB] text-white text-xs font-semibold hover:bg-blue-700 transition-colors cursor-pointer shrink-0"
                >
                  Start Journey
                </button>
              </div>
            )}
          </section>
        </div>

        {/* Right column: Family Circle Snapshot & Recent Notifications */}
        <div className="lg:col-span-5 min-w-0 space-y-6">
          <section className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">
                {isTa ? 'குடும்ப உறுப்பினர்கள்' : 'Family Circle'}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('family')}
                className="text-xs font-semibold text-[#0EA5E9] hover:underline cursor-pointer"
              >
                Manage Circle
              </button>
            </div>

            {!activeGroup ? (
              <div className="py-4 space-y-3">
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  You have not joined or created a Family Circle yet. Create one for your household or enter an invite code.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('family')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl ts-btn-primary text-white text-xs font-semibold cursor-pointer"
                >
                  <Users className="w-4 h-4" />
                  Create or Join Family Circle
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-sky-900/40">
                {members.map((m) => {
                  const isSelf = m.uid === profile.uid;
                  const mFreshness = classifyLocationFreshness(m.locationUpdatedAt, m.sharingEnabled);
                  const battLevel = isSelf && deviceBattery ? deviceBattery.level : m.batteryLevel;
                  const battCharging = isSelf && deviceBattery ? deviceBattery.charging : m.batteryCharging;
                  const battLabel = formatBatteryStatus(battLevel, battCharging);
                  const lowBatt = isLowBattery(battLevel, battCharging);

                  return (
                    <div key={m.uid} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {m.photoURL ? (
                          <img
                            src={m.photoURL}
                            alt={m.displayName}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-sky-800/60 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-[#DBEAFE] dark:bg-sky-950/70 text-[#2563EB] dark:text-cyan-300 font-bold text-xs flex items-center justify-center shrink-0">
                            {m.displayName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">
                            {m.displayName} {isSelf ? '(You)' : ''}
                          </p>
                          <p className="text-xs text-[#64748B] dark:text-slate-400 truncate tabular-nums">
                            {m.role === 'admin' ? 'Admin' : 'Member'} ·{' '}
                            {m.sharingEnabled ? `Sharing (${mFreshness})` : 'Location hidden'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {battLabel && (
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold tabular-nums ${
                              lowBatt
                                ? 'text-[#DC2626]'
                                : battCharging
                                ? 'text-[#16A34A]'
                                : 'text-[#64748B] dark:text-slate-400'
                            }`}
                            title="Device battery level"
                          >
                            {lowBatt ? (
                              <BatteryWarning className="w-3.5 h-3.5" />
                            ) : battCharging ? (
                              <BatteryCharging className="w-3.5 h-3.5" />
                            ) : (
                              <Battery className="w-3.5 h-3.5" />
                            )}
                            <span>{battLabel}</span>
                          </span>
                        )}
                        <span
                          className={`text-xs font-semibold shrink-0 ${
                            m.safetyStatus === 'sos'
                              ? 'text-[#DC2626]'
                              : m.safetyStatus === 'in_journey'
                              ? 'text-[#0EA5E9]'
                              : 'text-[#16A34A]'
                          }`}
                        >
                          {m.safetyStatus === 'sos'
                            ? 'SOS'
                            : m.safetyStatus === 'in_journey'
                            ? 'In Journey'
                            : 'Safe'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Your Safety Readiness Radial Card */}
          <section className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold">
                  {isTa ? 'உங்கள் பாதுகாப்பு தயார்நிலை' : 'Your Safety Readiness'}
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 tabular-nums">
                  {readinessCompleted} / {readinessChecks.length}{' '}
                  {isTa ? 'பாதுகாப்பு அமைப்புகள் தயார்' : 'safeguards configured'}
                </p>
              </div>
              <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                <svg className="w-24 h-24 -rotate-90 drop-shadow-[0_0_12px_rgba(34,211,238,0.28)]" viewBox="0 0 96 96" aria-hidden="true">
                  <defs>
                    <linearGradient id="tsReadinessGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor={readinessPct === 100 ? '#22D3EE' : '#2563EB'} />
                      <stop offset="100%" stopColor={readinessPct === 100 ? '#10B981' : '#00D4FF'} />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="48"
                    cy="48"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="8"
                    className="text-slate-100 dark:text-[#14224A]"
                  />
                  <circle
                    cx="48"
                    cy="48"
                    r={ringRadius}
                    fill="none"
                    stroke="url(#tsReadinessGrad)"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className="transition-all duration-300"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-lg font-bold tabular-nums text-[#0F172A] dark:text-white">
                    {readinessPct}%
                  </span>
                </div>
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-sky-900/40">
              {readinessChecks.map((check) => (
                <div
                  key={check.id}
                  className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 ${
                        check.done ? 'text-[#10B981]' : 'text-slate-300 dark:text-slate-600'
                      }`}
                    />
                    <span
                      className={
                        check.done
                          ? 'text-[#0F172A] dark:text-slate-200 font-medium'
                          : 'text-[#64748B] dark:text-slate-400'
                      }
                    >
                      {check.label}
                    </span>
                  </div>
                  {!check.done && (
                    <button
                      type="button"
                      onClick={check.onAction}
                      className="text-[11px] font-semibold text-[#0EA5E9] dark:text-cyan-400 hover:underline cursor-pointer shrink-0"
                    >
                      {check.actionLabel}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white dark:bg-[#0C1532] border border-slate-200 dark:border-sky-900/50 rounded-2xl p-4 sm:p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">
                {isTa ? 'சமீபத்திய அறிவிப்புகள்' : 'Recent Activity'}
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="text-xs font-semibold text-[#0EA5E9] hover:underline cursor-pointer"
              >
                All Alerts ({notifications.filter((n) => !n.isRead).length} unread)
              </button>
            </div>

            {notifications.length === 0 && recentJourneys.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-slate-400 py-2">
                No recent notifications or completed journeys yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-sky-900/40">
                {notifications.slice(0, 4).map((n) => (
                  <div key={n.id} className="py-2.5 first:pt-0 last:pb-0">
                    <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100 flex items-center gap-1.5">
                      {n.type === 'low_battery' && (
                        <BatteryWarning className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />
                      )}
                      <span>{n.title}</span>
                    </p>
                    <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 line-clamp-2">
                      {n.message}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Honest Technical Limitations Footer Card */}
      <div className="rounded-2xl bg-slate-100/80 dark:bg-[#0C1532]/70 border border-slate-200 dark:border-sky-900/45 p-4 text-xs text-[#64748B] dark:text-slate-400 leading-relaxed space-y-1">
        <p>{copy.disclosures.technicalLimits}</p>
        <p>{copy.disclosures.sosDisclaimer}</p>
      </div>
    </div>
  );
};
