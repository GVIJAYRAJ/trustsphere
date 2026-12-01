import type { Timestamp } from 'firebase/firestore';
import type {
  AiConversationMessage,
  BackendAuthUser,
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
import { apiFetch, getAccessToken, getSessionUser } from './authSession';

function makeTimestamp(value: string | number | undefined): Timestamp {
  const ms =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
      ? Date.parse(value) || Date.now()
      : Date.now();
  return {
    seconds: Math.floor(ms / 1000),
    nanoseconds: 0,
    toMillis: () => ms,
    toDate: () => new Date(ms),
    isEqual: () => false,
    valueOf: () => String(ms),
  } as unknown as Timestamp;
}

export function mapBackendUserToProfile(u: BackendAuthUser): UserProfile {
  return {
    uid: u.id,
    fullName: u.full_name,
    email: u.email,
    phoneNumber: u.phone_number,
    photoURL: u.photo_url,
    preferredLanguage: u.preferred_language,
    acceptedTerms: u.accepted_terms,
    activeGroupId: u.active_group_id,
    notifySafeZones: u.notify_safe_zones,
    notifyJourneys: u.notify_journeys,
    notifySos: u.notify_sos,
    notifyLowBattery: u.notify_low_battery,
    hideAddressOnLockScreen: u.hide_address_on_lock_screen,
    createdAt: makeTimestamp(u.created_at),
    updatedAt: makeTimestamp(u.updated_at),
  };
}

interface BootstrapPayload {
  user: BackendAuthUser;
  groups: Array<Omit<FamilyGroup, 'createdAt' | 'updatedAt'> & { createdAt: number; updatedAt: number }>;
  members: Array<Omit<FamilyMember, 'joinedAt' | 'updatedAt'> & { joinedAt: number; updatedAt: number }>;
  journeys: Array<
    Omit<Journey, 'startedAt' | 'completedAt' | 'updatedAt'> & {
      startedAt: number;
      completedAt?: number;
      updatedAt: number;
    }
  >;
  safeZones: Array<Omit<SafeZone, 'createdAt' | 'updatedAt'> & { createdAt: number; updatedAt: number }>;
  safeZoneHistory?: Array<Omit<SafeZoneHistoryEvent, 'recordedAt'> & { recordedAt: number }>;
  batteryHistory?: Array<Omit<BatteryHistorySample, 'recordedAt'> & { recordedAt: number }>;
  emergencyContacts: Array<
    Omit<EmergencyContact, 'createdAt' | 'updatedAt'> & { createdAt: number; updatedAt: number }
  >;
  sosAlerts: Array<
    Omit<SosAlert, 'activatedAt' | 'resolvedAt' | 'updatedAt'> & {
      activatedAt: number;
      resolvedAt?: number;
      updatedAt: number;
    }
  >;
  notifications: Array<Omit<NotificationItem, 'createdAt'> & { createdAt: number }>;
  aiMessages: Array<Omit<AiConversationMessage, 'createdAt'> & { createdAt: number }>;
}

export interface HydratedUserWorkspace {
  profile: UserProfile;
  groups: FamilyGroup[];
  members: FamilyMember[];
  journeys: Journey[];
  safeZones: SafeZone[];
  safeZoneHistory: SafeZoneHistoryEvent[];
  batteryHistory: BatteryHistorySample[];
  emergencyContacts: EmergencyContact[];
  sosAlerts: SosAlert[];
  notifications: NotificationItem[];
  aiMessages: AiConversationMessage[];
}

const backendOnlyGroupIds = new Set<string>();

export function markBackendOnlyGroup(groupId: string): void {
  if (groupId) backendOnlyGroupIds.add(groupId);
}

export function unmarkBackendOnlyGroup(groupId: string): void {
  if (groupId) backendOnlyGroupIds.delete(groupId);
}

export function isBackendOnlyGroup(groupId?: string | null): boolean {
  return Boolean(groupId && backendOnlyGroupIds.has(groupId));
}

export function clearBackendOnlyGroups(): void {
  backendOnlyGroupIds.clear();
}

export function isUsingBackendUserMode(firebaseActive: boolean): boolean {
  return !firebaseActive && Boolean(getAccessToken()) && getSessionUser()?.role === 'USER';
}

const listeners = new Set<() => void>();

export function subscribeBackendWorkspaceRefresh(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function notifyBackendWorkspaceRefresh(): void {
  listeners.forEach((cb) => cb());
}

export async function fetchBackendUserWorkspace(
  activeGroupId?: string | null
): Promise<HydratedUserWorkspace> {
  const qs = activeGroupId ? `?activeGroupId=${encodeURIComponent(activeGroupId)}` : '';
  const raw = await apiFetch<BootstrapPayload>(`/api/user/bootstrap${qs}`, { method: 'GET' });
  return {
    profile: mapBackendUserToProfile(raw.user),
    groups: raw.groups.map((g) => ({
      ...g,
      createdAt: makeTimestamp(g.createdAt),
      updatedAt: makeTimestamp(g.updatedAt),
    })),
    members: raw.members.map((m) => ({
      ...m,
      joinedAt: makeTimestamp(m.joinedAt),
      updatedAt: makeTimestamp(m.updatedAt),
    })),
    journeys: raw.journeys.map((j) => ({
      ...j,
      startedAt: makeTimestamp(j.startedAt),
      completedAt: j.completedAt ? makeTimestamp(j.completedAt) : undefined,
      updatedAt: makeTimestamp(j.updatedAt),
    })),
    safeZones: raw.safeZones.map((z) => ({
      ...z,
      createdAt: makeTimestamp(z.createdAt),
      updatedAt: makeTimestamp(z.updatedAt),
    })),
    safeZoneHistory: Array.isArray(raw.safeZoneHistory)
      ? raw.safeZoneHistory.map((e) => ({
          ...e,
          recordedAt: makeTimestamp(e.recordedAt),
        }))
      : [],
    batteryHistory: Array.isArray(raw.batteryHistory)
      ? raw.batteryHistory.map((b) => ({
          ...b,
          recordedAt: makeTimestamp(b.recordedAt),
        }))
      : [],
    emergencyContacts: raw.emergencyContacts.map((c) => ({
      ...c,
      createdAt: makeTimestamp(c.createdAt),
      updatedAt: makeTimestamp(c.updatedAt),
    })),
    sosAlerts: raw.sosAlerts.map((a) => ({
      ...a,
      activatedAt: makeTimestamp(a.activatedAt),
      resolvedAt: a.resolvedAt ? makeTimestamp(a.resolvedAt) : undefined,
      updatedAt: makeTimestamp(a.updatedAt),
    })),
    notifications: raw.notifications.map((n) => ({
      ...n,
      createdAt: makeTimestamp(n.createdAt),
    })),
    aiMessages: raw.aiMessages.map((m) => ({
      ...m,
      createdAt: makeTimestamp(m.createdAt),
    })),
  };
}

export async function mirrorFirestoreGroupsToBackend(params: {
  groups: Array<{ id: string; groupName: string; inviteCode: string; createdBy: string }>;
  activeGroupId?: string;
  sharingEnabled?: boolean;
  sharingDuration?: FamilyMember['sharingDuration'];
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  batteryLevel?: number;
  batteryCharging?: boolean;
  safetyStatus?: FamilyMember['safetyStatus'];
}): Promise<void> {
  if (!getAccessToken() || getSessionUser()?.role !== 'USER' || params.groups.length === 0) {
    return;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  try {
    await apiFetch('/api/user/family-groups/mirror', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  } catch {
    // Non-blocking background sync
  }
}
