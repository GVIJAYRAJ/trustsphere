import type { Timestamp } from 'firebase/firestore';
import type {
  BatteryHistorySample,
  EmergencyContact,
  FamilyGroup,
  FamilyMember,
  Journey,
  NotificationItem,
  SafeZone,
  SafeZoneHistoryEvent,
  SosAlert,
  UserProfile,
} from '../types/safecircle';

const STORAGE_PREFIX = 'trustsphere_safe_offline_v1_';

export function makeSafeTimestamp(value: unknown): Timestamp {
  let ms = Date.now();
  if (typeof value === 'number' && Number.isFinite(value)) {
    ms = value;
  } else if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) ms = parsed;
  } else if (
    typeof value === 'object' &&
    value !== null &&
    'toMillis' in value &&
    typeof (value as { toMillis?: unknown }).toMillis === 'function'
  ) {
    try {
      ms = (value as { toMillis: () => number }).toMillis();
    } catch {
      ms = Date.now();
    }
  } else if (
    typeof value === 'object' &&
    value !== null &&
    'seconds' in value &&
    typeof (value as { seconds?: unknown }).seconds === 'number'
  ) {
    ms = (value as { seconds: number }).seconds * 1000;
  }

  return {
    seconds: Math.floor(ms / 1000),
    nanoseconds: 0,
    toMillis: () => ms,
    toDate: () => new Date(ms),
    isEqual: () => false,
    valueOf: () => String(ms),
  } as unknown as Timestamp;
}

function toMs(ts: unknown): number {
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toMillis' in ts &&
    typeof (ts as { toMillis?: unknown }).toMillis === 'function'
  ) {
    try {
      return (ts as { toMillis: () => number }).toMillis();
    } catch {
      return Date.now();
    }
  }
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'seconds' in ts &&
    typeof (ts as { seconds?: unknown }).seconds === 'number'
  ) {
    return (ts as { seconds: number }).seconds * 1000;
  }
  return Date.now();
}

export interface SafeOfflineCoords {
  lat: number;
  lng: number;
  accuracy?: number;
}

export interface SafeOfflineSnapshot {
  version: 1;
  userUid: string;
  savedAt: number;
  currentCoords: SafeOfflineCoords | null;
  locationUpdatedAt: number | null;
  profile: UserProfile;
  groups: FamilyGroup[];
  members: FamilyMember[];
  safeZones: SafeZone[];
  safeZoneHistory: SafeZoneHistoryEvent[];
  batteryHistory: BatteryHistorySample[];
  emergencyContacts: EmergencyContact[];
  journeys: Journey[];
  sosAlerts: SosAlert[];
  notifications: NotificationItem[];
}

interface SerializedSnapshot {
  version: 1;
  userUid: string;
  savedAt: number;
  currentCoords: SafeOfflineCoords | null;
  locationUpdatedAt: number | null;
  profile: Omit<UserProfile, 'createdAt' | 'updatedAt'> & {
    createdAt: number;
    updatedAt: number;
  };
  groups: Array<
    Omit<FamilyGroup, 'createdAt' | 'updatedAt'> & {
      createdAt: number;
      updatedAt: number;
    }
  >;
  members: Array<
    Omit<FamilyMember, 'joinedAt' | 'updatedAt'> & {
      joinedAt: number;
      updatedAt: number;
    }
  >;
  safeZones: Array<
    Omit<SafeZone, 'createdAt' | 'updatedAt'> & {
      createdAt: number;
      updatedAt: number;
    }
  >;
  safeZoneHistory?: Array<
    Omit<SafeZoneHistoryEvent, 'recordedAt'> & {
      recordedAt: number;
    }
  >;
  batteryHistory?: Array<
    Omit<BatteryHistorySample, 'recordedAt'> & {
      recordedAt: number;
    }
  >;
  emergencyContacts: Array<
    Omit<EmergencyContact, 'createdAt' | 'updatedAt'> & {
      createdAt: number;
      updatedAt: number;
    }
  >;
  journeys: Array<
    Omit<Journey, 'startedAt' | 'completedAt' | 'updatedAt'> & {
      startedAt: number;
      completedAt?: number;
      updatedAt: number;
    }
  >;
  sosAlerts: Array<
    Omit<SosAlert, 'activatedAt' | 'resolvedAt' | 'updatedAt'> & {
      activatedAt: number;
      resolvedAt?: number;
      updatedAt: number;
    }
  >;
  notifications: Array<
    Omit<NotificationItem, 'createdAt'> & {
      createdAt: number;
    }
  >;
}

export function saveSafeOfflineSnapshot(params: {
  userUid: string;
  profile: UserProfile;
  currentCoords: SafeOfflineCoords | null;
  locationUpdatedAt: number | null;
  groups: FamilyGroup[];
  members: FamilyMember[];
  safeZones: SafeZone[];
  safeZoneHistory?: SafeZoneHistoryEvent[];
  batteryHistory?: BatteryHistorySample[];
  emergencyContacts: EmergencyContact[];
  journeys: Journey[];
  sosAlerts: SosAlert[];
  notifications: NotificationItem[];
}): number | null {
  if (!params.userUid || typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  const savedAt = Date.now();
  try {
    const payload: SerializedSnapshot = {
      version: 1,
      userUid: params.userUid,
      savedAt,
      currentCoords: params.currentCoords,
      locationUpdatedAt: params.locationUpdatedAt,
      profile: {
        ...params.profile,
        createdAt: toMs(params.profile.createdAt),
        updatedAt: toMs(params.profile.updatedAt),
      },
      groups: params.groups.slice(0, 20).map((g) => ({
        ...g,
        createdAt: toMs(g.createdAt),
        updatedAt: toMs(g.updatedAt),
      })),
      members: params.members.slice(0, 30).map((m) => ({
        ...m,
        joinedAt: toMs(m.joinedAt),
        updatedAt: toMs(m.updatedAt),
      })),
      safeZones: params.safeZones.slice(0, 40).map((z) => ({
        ...z,
        createdAt: toMs(z.createdAt),
        updatedAt: toMs(z.updatedAt),
      })),
      safeZoneHistory: (params.safeZoneHistory || []).slice(0, 80).map((e) => ({
        ...e,
        recordedAt: toMs(e.recordedAt),
      })),
      batteryHistory: (params.batteryHistory || []).slice(-160).map((b) => ({
        ...b,
        recordedAt: toMs(b.recordedAt),
      })),
      emergencyContacts: params.emergencyContacts.slice(0, 40).map((c) => ({
        ...c,
        createdAt: toMs(c.createdAt),
        updatedAt: toMs(c.updatedAt),
      })),
      journeys: params.journeys.slice(0, 20).map((j) => ({
        ...j,
        startedAt: toMs(j.startedAt),
        completedAt: j.completedAt ? toMs(j.completedAt) : undefined,
        updatedAt: toMs(j.updatedAt),
      })),
      sosAlerts: params.sosAlerts.slice(0, 20).map((a) => ({
        ...a,
        activatedAt: toMs(a.activatedAt),
        resolvedAt: a.resolvedAt ? toMs(a.resolvedAt) : undefined,
        updatedAt: toMs(a.updatedAt),
      })),
      notifications: params.notifications.slice(0, 30).map((n) => ({
        ...n,
        createdAt: toMs(n.createdAt),
      })),
    };

    window.localStorage.setItem(`${STORAGE_PREFIX}${params.userUid}`, JSON.stringify(payload));
    return savedAt;
  } catch {
    return null;
  }
}

export function loadSafeOfflineSnapshot(userUid: string): SafeOfflineSnapshot | null {
  if (!userUid || typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${userUid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SerializedSnapshot>;
    if (!parsed || parsed.version !== 1 || parsed.userUid !== userUid || !parsed.profile) {
      return null;
    }

    return {
      version: 1,
      userUid: parsed.userUid,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
      currentCoords: parsed.currentCoords ?? null,
      locationUpdatedAt: typeof parsed.locationUpdatedAt === 'number' ? parsed.locationUpdatedAt : null,
      profile: {
        ...parsed.profile,
        createdAt: makeSafeTimestamp(parsed.profile.createdAt),
        updatedAt: makeSafeTimestamp(parsed.profile.updatedAt),
      },
      groups: Array.isArray(parsed.groups)
        ? parsed.groups.map((g) => ({
            ...g,
            createdAt: makeSafeTimestamp(g.createdAt),
            updatedAt: makeSafeTimestamp(g.updatedAt),
          }))
        : [],
      members: Array.isArray(parsed.members)
        ? parsed.members.map((m) => ({
            ...m,
            joinedAt: makeSafeTimestamp(m.joinedAt),
            updatedAt: makeSafeTimestamp(m.updatedAt),
          }))
        : [],
      safeZones: Array.isArray(parsed.safeZones)
        ? parsed.safeZones.map((z) => ({
            ...z,
            createdAt: makeSafeTimestamp(z.createdAt),
            updatedAt: makeSafeTimestamp(z.updatedAt),
          }))
        : [],
      safeZoneHistory: Array.isArray(parsed.safeZoneHistory)
        ? parsed.safeZoneHistory.map((e) => ({
            ...e,
            recordedAt: makeSafeTimestamp(e.recordedAt),
          }))
        : [],
      batteryHistory: Array.isArray(parsed.batteryHistory)
        ? parsed.batteryHistory.map((b) => ({
            ...b,
            recordedAt: makeSafeTimestamp(b.recordedAt),
          }))
        : [],
      emergencyContacts: Array.isArray(parsed.emergencyContacts)
        ? parsed.emergencyContacts.map((c) => ({
            ...c,
            createdAt: makeSafeTimestamp(c.createdAt),
            updatedAt: makeSafeTimestamp(c.updatedAt),
          }))
        : [],
      journeys: Array.isArray(parsed.journeys)
        ? parsed.journeys.map((j) => ({
            ...j,
            startedAt: makeSafeTimestamp(j.startedAt),
            completedAt: j.completedAt ? makeSafeTimestamp(j.completedAt) : undefined,
            updatedAt: makeSafeTimestamp(j.updatedAt),
          }))
        : [],
      sosAlerts: Array.isArray(parsed.sosAlerts)
        ? parsed.sosAlerts.map((a) => ({
            ...a,
            activatedAt: makeSafeTimestamp(a.activatedAt),
            resolvedAt: a.resolvedAt ? makeSafeTimestamp(a.resolvedAt) : undefined,
            updatedAt: makeSafeTimestamp(a.updatedAt),
          }))
        : [],
      notifications: Array.isArray(parsed.notifications)
        ? parsed.notifications.map((n) => ({
            ...n,
            createdAt: makeSafeTimestamp(n.createdAt),
          }))
        : [],
    };
  } catch {
    return null;
  }
}

export function clearSafeOfflineSnapshot(userUid?: string | null): void {
  if (!userUid || typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.removeItem(`${STORAGE_PREFIX}${userUid}`);
  } catch {
    // Ignore storage removal failures
  }
}

export function isNetworkOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('client is offline') ||
    msg.includes('unavailable')
  );
}
