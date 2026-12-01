import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { apiFetch, getAccessToken, getSessionUser } from './authSession';
import {
  isBackendOnlyGroup,
  isUsingBackendUserMode,
  markBackendOnlyGroup,
  notifyBackendWorkspaceRefresh,
} from './backendDataBridge';
import { computeSharingExpiry, generateId, generateInviteCode } from './geo';

function canMirrorToBackend(): boolean {
  return (
    Boolean(auth.currentUser) &&
    Boolean(getAccessToken()) &&
    getSessionUser()?.role === 'USER' &&
    (typeof navigator === 'undefined' || navigator.onLine !== false)
  );
}
import type {
  AiConversationMessage,
  BatteryHistorySample,
  EmergencyContact,
  FamilyGroup,
  FamilyInvitation,
  FamilyMember,
  Journey,
  LanguageCode,
  NotificationItem,
  NotificationType,
  SafeZone,
  SafeZoneCategory,
  SafeZoneHistoryEvent,
  SafeZoneHistoryEventType,
  SafetyStatus,
  SharingDuration,
  SosAlert,
  UserProfile,
} from '../types/safecircle';

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }

    const cleanPhoto = user.photoURL?.trim();
    const payload = {
      uid: user.uid,
      fullName:
        (user.displayName || user.email?.split('@')[0] || 'TrustSphere User').trim().slice(0, 100) ||
        'TrustSphere User',
      email: (user.email || 'unknown@example.com').trim().slice(0, 150),
      ...(cleanPhoto ? { photoURL: cleanPhoto.slice(0, 500) } : {}),
      preferredLanguage: 'en' as LanguageCode,
      acceptedTerms: true,
      notifySafeZones: true,
      notifyJourneys: true,
      notifySos: true,
      notifyLowBattery: true,
      hideAddressOnLockScreen: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, payload);
    const createdSnap = await getDoc(ref);
    return createdSnap.data() as UserProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      | 'fullName'
      | 'phoneNumber'
      | 'preferredLanguage'
      | 'acceptedTerms'
      | 'activeGroupId'
      | 'notifySafeZones'
      | 'notifyJourneys'
      | 'notifySos'
      | 'notifyLowBattery'
      | 'hideAddressOnLockScreen'
    >
  >
): Promise<void> {
  const path = `users/${uid}`;
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    await apiFetch('/api/user/profile', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    notifyBackendWorkspaceRefresh();
    return;
  }
  try {
    const ref = doc(db, 'users', uid);
    const cleanUpdates: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    for (const [k, v] of Object.entries(updates)) {
      if (v === undefined) continue;
      if (k === 'fullName' && typeof v === 'string') {
        const trimmed = v.trim().slice(0, 100);
        if (trimmed) cleanUpdates[k] = trimmed;
      } else if (k === 'phoneNumber' && typeof v === 'string') {
        cleanUpdates[k] = v.trim().slice(0, 32);
      } else if (k === 'activeGroupId' && typeof v === 'string') {
        cleanUpdates[k] = v.trim().slice(0, 128);
      } else {
        cleanUpdates[k] = v;
      }
    }
    await updateDoc(ref, cleanUpdates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      onData(snap.exists() ? (snap.data() as UserProfile) : null);
    },
    (err) => handleFirestoreError(err, OperationType.GET, path)
  );
}

export function subscribeMyFamilyGroups(
  uid: string,
  onData: (groups: FamilyGroup[]) => void
): Unsubscribe {
  const path = 'familyGroups';
  const q = query(collection(db, 'familyGroups'), where('memberUids', 'array-contains', uid));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs.map((d) => d.data() as FamilyGroup);
      onData(rows);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeGroupMembers(
  groupId: string,
  onData: (members: FamilyMember[]) => void
): Unsubscribe {
  const path = `familyGroups/${groupId}/members`;
  return onSnapshot(
    collection(db, 'familyGroups', groupId, 'members'),
    (snap) => {
      onData(snap.docs.map((d) => d.data() as FamilyMember));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function createFamilyGroup(params: {
  uid: string;
  displayName: string;
  photoURL?: string;
  groupName: string;
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  batteryLevel?: number;
  batteryCharging?: boolean;
}): Promise<{ groupId: string; inviteCode: string }> {
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    const res = await apiFetch<{ group: { id: string; inviteCode: string } }>(
      '/api/user/family-groups',
      {
        method: 'POST',
        body: JSON.stringify({
          groupName: params.groupName,
          latitude: params.latitude,
          longitude: params.longitude,
          accuracy: params.accuracy,
          batteryLevel: params.batteryLevel,
          batteryCharging: params.batteryCharging,
        }),
      }
    );
    notifyBackendWorkspaceRefresh();
    return { groupId: res.group.id, inviteCode: res.group.inviteCode };
  }
  const groupId = generateId('grp');
  const inviteCode = generateInviteCode();
  const groupPath = `familyGroups/${groupId}`;
  const safeGroupName = params.groupName.trim().slice(0, 80) || 'Family Circle';
  const safeDisplayName = params.displayName.trim().slice(0, 100) || 'TrustSphere Admin';
  const cleanPhoto = params.photoURL?.trim();
  const hasCoords =
    typeof params.latitude === 'number' &&
    Number.isFinite(params.latitude) &&
    typeof params.longitude === 'number' &&
    Number.isFinite(params.longitude);
  const nowMs = Date.now();

  try {
    if (auth.currentUser && auth.currentUser.uid === params.uid) {
      await ensureUserProfile(auth.currentUser);
    }

    const batch = writeBatch(db);

    batch.set(doc(db, 'familyGroups', groupId), {
      id: groupId,
      groupName: safeGroupName,
      createdBy: params.uid,
      inviteCode,
      memberUids: [params.uid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'familyGroups', groupId, 'members', params.uid), {
      uid: params.uid,
      groupId,
      displayName: safeDisplayName,
      ...(cleanPhoto ? { photoURL: cleanPhoto.slice(0, 500) } : {}),
      role: 'admin',
      sharingEnabled: true,
      sharingDuration: 'manual',
      ...(hasCoords
        ? {
            latitude: params.latitude,
            longitude: params.longitude,
            locationUpdatedAt: nowMs,
          }
        : {}),
      ...(typeof params.accuracy === 'number' && Number.isFinite(params.accuracy)
        ? { accuracy: params.accuracy }
        : {}),
      ...(typeof params.batteryLevel === 'number' && Number.isFinite(params.batteryLevel)
        ? {
            batteryLevel: Math.min(100, Math.max(0, Math.round(params.batteryLevel))),
            batteryUpdatedAt: nowMs,
          }
        : {}),
      ...(typeof params.batteryCharging === 'boolean'
        ? { batteryCharging: params.batteryCharging }
        : {}),
      safetyStatus: 'safe',
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'familyInvitations', inviteCode), {
      inviteCode,
      groupId,
      groupName: safeGroupName,
      invitedBy: params.uid,
      invitedByName: safeDisplayName,
      status: 'active',
      createdAt: serverTimestamp(),
    });

    batch.update(doc(db, 'users', params.uid), {
      activeGroupId: groupId,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    if (canMirrorToBackend()) {
      void apiFetch('/api/user/family-groups', {
        method: 'POST',
        body: JSON.stringify({
          id: groupId,
          inviteCode,
          groupName: safeGroupName,
          latitude: params.latitude,
          longitude: params.longitude,
          accuracy: params.accuracy,
          batteryLevel: params.batteryLevel,
          batteryCharging: params.batteryCharging,
        }),
      })
        .then(() => notifyBackendWorkspaceRefresh())
        .catch(() => {});
    }
    return { groupId, inviteCode };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, groupPath);
  }
}

export async function repairCreatorGroupRecords(params: {
  group: FamilyGroup;
  uid: string;
  displayName: string;
  photoURL?: string;
}): Promise<boolean> {
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    return false;
  }
  if (params.group.createdBy !== params.uid) {
    return false;
  }
  const memberRef = doc(db, 'familyGroups', params.group.id, 'members', params.uid);
  const inviteRef = doc(db, 'familyInvitations', params.group.inviteCode);
  const path = `familyGroups/${params.group.id}/members/${params.uid}`;

  try {
    const [memberSnap, inviteSnap] = await Promise.all([
      getDoc(memberRef),
      getDoc(inviteRef),
    ]);
    if (memberSnap.exists() && inviteSnap.exists()) {
      return false;
    }

    const safeDisplayName = params.displayName.trim().slice(0, 100) || 'TrustSphere Admin';
    const safeGroupName = params.group.groupName.trim().slice(0, 80) || 'Family Circle';
    const batch = writeBatch(db);

    if (!memberSnap.exists()) {
      batch.set(memberRef, {
        uid: params.uid,
        groupId: params.group.id,
        displayName: safeDisplayName,
        ...(params.photoURL ? { photoURL: params.photoURL.slice(0, 500) } : {}),
        role: 'admin',
        sharingEnabled: true,
        sharingDuration: 'manual',
        safetyStatus: 'safe',
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (!inviteSnap.exists()) {
      batch.set(inviteRef, {
        inviteCode: params.group.inviteCode,
        groupId: params.group.id,
        groupName: safeGroupName,
        invitedBy: params.uid,
        invitedByName: safeDisplayName,
        status: 'active',
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function createFamilyInvitation(params: {
  uid: string;
  displayName: string;
  groupId: string;
  groupName: string;
  invitedEmail?: string;
}): Promise<FamilyInvitation> {
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    const res = await apiFetch<{ groups: Array<{ id: string; inviteCode: string; groupName: string }> }>(
      '/api/user/bootstrap',
      { method: 'GET' }
    );
    const matched = res.groups.find((g) => g.id === params.groupId);
    const code = matched?.inviteCode || generateInviteCode();
    return {
      inviteCode: code,
      groupId: params.groupId,
      groupName: params.groupName,
      invitedBy: params.uid,
      invitedByName: params.displayName,
      invitedEmail: params.invitedEmail,
      status: 'active',
      createdAt: serverTimestamp() as unknown as FamilyInvitation['createdAt'],
    };
  }
  const inviteCode = generateInviteCode();
  const path = `familyInvitations/${inviteCode}`;
  try {
    const payload = {
      inviteCode,
      groupId: params.groupId,
      groupName: params.groupName.trim().slice(0, 80) || 'Family Circle',
      invitedBy: params.uid,
      invitedByName: params.displayName.trim().slice(0, 100) || 'TrustSphere Member',
      ...(params.invitedEmail?.trim() ? { invitedEmail: params.invitedEmail.trim().slice(0, 150) } : {}),
      status: 'active' as const,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'familyInvitations', inviteCode), payload);
    const snap = await getDoc(doc(db, 'familyInvitations', inviteCode));
    return snap.data() as FamilyInvitation;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function joinFamilyGroupByCode(params: {
  uid: string;
  displayName: string;
  photoURL?: string;
  inviteCode: string;
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  batteryLevel?: number;
  batteryCharging?: boolean;
}): Promise<{ groupId: string; groupName: string }> {
  const code = params.inviteCode.trim().toUpperCase();
  if (!/^[A-Z0-9_\-]{4,32}$/.test(code)) {
    throw new Error('Please enter a valid Joining ID (for example, SC-7K4M2P).');
  }

  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    const res = await apiFetch<{ groupId: string; groupName: string }>(
      '/api/user/family-groups/join',
      {
        method: 'POST',
        body: JSON.stringify({
          inviteCode: code,
          latitude: params.latitude,
          longitude: params.longitude,
          accuracy: params.accuracy,
          batteryLevel: params.batteryLevel,
          batteryCharging: params.batteryCharging,
        }),
      }
    );
    notifyBackendWorkspaceRefresh();
    return res;
  }

  const invPath = `familyInvitations/${code}`;
  let invSnap;
  try {
    invSnap = await getDoc(doc(db, 'familyInvitations', code));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, invPath);
  }

  if (!invSnap.exists()) {
    if (canMirrorToBackend()) {
      try {
        const res = await apiFetch<{ groupId: string; groupName: string }>(
          '/api/user/family-groups/join',
          {
            method: 'POST',
            body: JSON.stringify({
              inviteCode: code,
              latitude: params.latitude,
              longitude: params.longitude,
              accuracy: params.accuracy,
              batteryLevel: params.batteryLevel,
              batteryCharging: params.batteryCharging,
            }),
          }
        );
        markBackendOnlyGroup(res.groupId);
        notifyBackendWorkspaceRefresh();
        return res;
      } catch {
        // Fall through to unified Invalid Joining ID error below
      }
    }
    throw new Error('Invalid Joining ID. Please verify the exact invitation code with your family member.');
  }
  const inv = invSnap.data() as FamilyInvitation;
  if (inv.status !== 'active') {
    throw new Error('This Joining ID has been revoked or is no longer active.');
  }

  const groupId = inv.groupId;
  if (!groupId || !/^[a-zA-Z0-9_\-]{1,128}$/.test(groupId)) {
    throw new Error('This Joining ID points to an invalid family circle.');
  }

  const groupPath = `familyGroups/${groupId}`;
  const memberPath = `familyGroups/${groupId}/members/${params.uid}`;

  // Check caller's own membership document (allowed via isOwner(memberUid) without exposing group data)
  let existingMemberSnap;
  try {
    existingMemberSnap = await getDoc(doc(db, 'familyGroups', groupId, 'members', params.uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, memberPath);
  }

  if (existingMemberSnap.exists()) {
    await updateUserProfile(params.uid, { activeGroupId: groupId });
    await updateMyLocationSharing({
      groupId,
      uid: params.uid,
      sharingEnabled: true,
      sharingDuration: 'manual',
      latitude: params.latitude,
      longitude: params.longitude,
      accuracy: params.accuracy,
      batteryLevel: params.batteryLevel,
      batteryCharging: params.batteryCharging,
    }).catch(() => {});
    if (canMirrorToBackend()) {
      void apiFetch('/api/user/family-groups/join', {
        method: 'POST',
        body: JSON.stringify({
          inviteCode: code,
          groupId,
          groupName: inv.groupName,
          latitude: params.latitude,
          longitude: params.longitude,
          accuracy: params.accuracy,
          batteryLevel: params.batteryLevel,
          batteryCharging: params.batteryCharging,
        }),
      })
        .then(() => notifyBackendWorkspaceRefresh())
        .catch(() => {});
    }
    return { groupId, groupName: inv.groupName };
  }

  // Ensure caller's /users/{uid} document exists before updating activeGroupId inside the batch
  if (auth.currentUser && auth.currentUser.uid === params.uid) {
    await ensureUserProfile(auth.currentUser);
  }

  const safeDisplayName = params.displayName.trim().slice(0, 100) || 'TrustSphere Member';
  const cleanPhoto = params.photoURL?.trim();
  const hasCoords =
    typeof params.latitude === 'number' &&
    Number.isFinite(params.latitude) &&
    typeof params.longitude === 'number' &&
    Number.isFinite(params.longitude);
  const nowMs = Date.now();

  try {
    const batch = writeBatch(db);

    batch.update(doc(db, 'familyGroups', groupId), {
      memberUids: arrayUnion(params.uid),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'familyGroups', groupId, 'members', params.uid), {
      uid: params.uid,
      groupId,
      displayName: safeDisplayName,
      ...(cleanPhoto ? { photoURL: cleanPhoto.slice(0, 500) } : {}),
      role: 'member',
      sharingEnabled: true,
      sharingDuration: 'manual',
      ...(hasCoords
        ? {
            latitude: params.latitude,
            longitude: params.longitude,
            locationUpdatedAt: nowMs,
          }
        : {}),
      ...(typeof params.accuracy === 'number' && Number.isFinite(params.accuracy)
        ? { accuracy: params.accuracy }
        : {}),
      ...(typeof params.batteryLevel === 'number' && Number.isFinite(params.batteryLevel)
        ? {
            batteryLevel: Math.min(100, Math.max(0, Math.round(params.batteryLevel))),
            batteryUpdatedAt: nowMs,
          }
        : {}),
      ...(typeof params.batteryCharging === 'boolean'
        ? { batteryCharging: params.batteryCharging }
        : {}),
      safetyStatus: 'safe',
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'users', params.uid), {
      activeGroupId: groupId,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, groupPath);
  }

  // Now that the caller is an authorized member, fetch the group and notify members
  let resolvedGroupName = inv.groupName;
  try {
    const groupSnap = await getDoc(doc(db, 'familyGroups', groupId));
    const group = groupSnap.exists() ? (groupSnap.data() as FamilyGroup) : null;
    if (group?.groupName) {
      resolvedGroupName = group.groupName;
    }
    const viewerUids = group?.memberUids?.length
      ? group.memberUids
      : Array.from(new Set([params.uid, inv.invitedBy]));

    await createNotification({
      userId: params.uid,
      viewerUids,
      title: 'Family Member Joined',
      message: `${safeDisplayName} joined ${resolvedGroupName} and started live location sharing.`,
      type: 'invitation',
    });
  } catch {
    // Non-blocking notification failure after successful circle join
  }

  if (canMirrorToBackend()) {
    void apiFetch('/api/user/family-groups/join', {
      method: 'POST',
      body: JSON.stringify({
        inviteCode: code,
        groupId,
        groupName: resolvedGroupName,
        latitude: params.latitude,
        longitude: params.longitude,
        accuracy: params.accuracy,
        batteryLevel: params.batteryLevel,
        batteryCharging: params.batteryCharging,
      }),
    })
      .then(() => notifyBackendWorkspaceRefresh())
      .catch(() => {});
  }

  return { groupId, groupName: resolvedGroupName };
}

export async function updateMyLocationSharing(params: {
  groupId: string;
  uid: string;
  sharingEnabled: boolean;
  sharingDuration: SharingDuration;
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  batteryLevel?: number;
  batteryCharging?: boolean;
  safetyStatus?: SafetyStatus;
}): Promise<void> {
  if (
    isUsingBackendUserMode(Boolean(auth.currentUser)) ||
    isBackendOnlyGroup(params.groupId)
  ) {
    await apiFetch(`/api/user/family-groups/${encodeURIComponent(params.groupId)}/sharing`, {
      method: 'POST',
      body: JSON.stringify(params),
    });
    notifyBackendWorkspaceRefresh();
    return;
  }
  const path = `familyGroups/${params.groupId}/members/${params.uid}`;
  try {
    const payload: Record<string, unknown> = {
      sharingEnabled: params.sharingEnabled,
      sharingDuration: params.sharingDuration,
      updatedAt: serverTimestamp(),
    };
    const expiresAt = params.sharingEnabled
      ? computeSharingExpiry(params.sharingDuration)
      : undefined;
    if (typeof expiresAt === 'number' && Number.isFinite(expiresAt)) {
      payload.sharingExpiresAt = expiresAt;
    }
    if (
      typeof params.latitude === 'number' &&
      Number.isFinite(params.latitude) &&
      typeof params.longitude === 'number' &&
      Number.isFinite(params.longitude)
    ) {
      payload.latitude = params.latitude;
      payload.longitude = params.longitude;
      payload.locationUpdatedAt = Date.now();
    }
    if (typeof params.accuracy === 'number' && Number.isFinite(params.accuracy)) {
      payload.accuracy = params.accuracy;
    }
    if (typeof params.batteryLevel === 'number' && Number.isFinite(params.batteryLevel)) {
      payload.batteryLevel = Math.min(100, Math.max(0, Math.round(params.batteryLevel)));
      payload.batteryUpdatedAt = Date.now();
    }
    if (typeof params.batteryCharging === 'boolean') {
      payload.batteryCharging = params.batteryCharging;
    }
    if (params.safetyStatus) {
      payload.safetyStatus = params.safetyStatus;
    }
    await updateDoc(doc(db, 'familyGroups', params.groupId, 'members', params.uid), payload);
    if (canMirrorToBackend()) {
      void apiFetch(
        `/api/user/family-groups/${encodeURIComponent(params.groupId)}/sharing?mirror=1`,
        {
          method: 'POST',
          body: JSON.stringify(params),
        }
      ).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateMemberRole(params: {
  groupId: string;
  memberUid: string;
  role: 'admin' | 'member';
}): Promise<void> {
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    throw new Error('Role updates are supported for Google/Firebase-authenticated family circles.');
  }
  const path = `familyGroups/${params.groupId}/members/${params.memberUid}`;
  try {
    await updateDoc(doc(db, 'familyGroups', params.groupId, 'members', params.memberUid), {
      role: params.role,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeOrLeaveFamilyMember(params: {
  group: FamilyGroup;
  targetUid: string;
  isSelfLeaving: boolean;
}): Promise<void> {
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    throw new Error('Removing or leaving a circle is supported for Google/Firebase-authenticated circles.');
  }
  const path = `familyGroups/${params.group.id}`;
  try {
    if (params.isSelfLeaving && auth.currentUser && auth.currentUser.uid === params.targetUid) {
      await ensureUserProfile(auth.currentUser);
    }
    const batch = writeBatch(db);
    batch.delete(doc(db, 'familyGroups', params.group.id, 'members', params.targetUid));
    batch.update(doc(db, 'familyGroups', params.group.id), {
      memberUids: arrayRemove(params.targetUid),
      updatedAt: serverTimestamp(),
    });
    if (params.isSelfLeaving) {
      batch.update(doc(db, 'users', params.targetUid), {
        activeGroupId: '',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Journeys
export function subscribeJourneys(
  uid: string,
  onData: (journeys: Journey[]) => void
): Unsubscribe {
  const path = 'journeys';
  const q = query(
    collection(db, 'journeys'),
    where('viewerUids', 'array-contains', uid),
    orderBy('startedAt', 'desc')
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as Journey));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function createJourney(params: {
  userId: string;
  userName: string;
  groupId: string;
  viewerUids: string[];
  startLabel: string;
  destinationLabel: string;
  startLat?: number;
  startLng?: number;
  destLat?: number;
  destLng?: number;
  expectedArrivalAt: number;
  notes?: string;
}): Promise<string> {
  if (
    isUsingBackendUserMode(Boolean(auth.currentUser)) ||
    isBackendOnlyGroup(params.groupId)
  ) {
    const expectedMinutes = Math.max(
      5,
      Math.round((params.expectedArrivalAt - Date.now()) / 60000)
    );
    const res = await apiFetch<{ journey: { id: string } }>('/api/user/journeys', {
      method: 'POST',
      body: JSON.stringify({ ...params, expectedMinutes }),
    });
    notifyBackendWorkspaceRefresh();
    return res.journey.id;
  }
  const id = generateId('jrn');
  const path = `journeys/${id}`;
  try {
    const viewers = Array.from(new Set([params.userId, ...params.viewerUids])).slice(0, 25);
    const safeUserName = params.userName.trim().slice(0, 100) || 'TrustSphere User';
    const safeStart = params.startLabel.trim().slice(0, 200) || 'Current Location';
    const safeDest = params.destinationLabel.trim().slice(0, 200) || 'Destination';

    let hasMemberRecord = false;
    if (params.groupId) {
      try {
        const mSnap = await getDoc(doc(db, 'familyGroups', params.groupId, 'members', params.userId));
        hasMemberRecord = mSnap.exists();
      } catch {
        hasMemberRecord = false;
      }
    }

    const batch = writeBatch(db);

    batch.set(doc(db, 'journeys', id), {
      id,
      userId: params.userId,
      userName: safeUserName,
      groupId: params.groupId,
      viewerUids: viewers,
      startLabel: safeStart,
      destinationLabel: safeDest,
      ...(typeof params.startLat === 'number' && Number.isFinite(params.startLat) ? { startLat: params.startLat } : {}),
      ...(typeof params.startLng === 'number' && Number.isFinite(params.startLng) ? { startLng: params.startLng } : {}),
      ...(typeof params.destLat === 'number' && Number.isFinite(params.destLat) ? { destLat: params.destLat } : {}),
      ...(typeof params.destLng === 'number' && Number.isFinite(params.destLng) ? { destLng: params.destLng } : {}),
      expectedArrivalAt: params.expectedArrivalAt,
      status: 'active',
      ...(params.notes?.trim() ? { notes: params.notes.trim().slice(0, 300) } : {}),
      startedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (hasMemberRecord) {
      batch.update(doc(db, 'familyGroups', params.groupId, 'members', params.userId), {
        safetyStatus: 'in_journey',
        updatedAt: serverTimestamp(),
      });
    }

    const notifId = generateId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      userId: params.userId,
      viewerUids: viewers,
      title: 'Safe Journey Started',
      message: `${safeUserName} started a journey to ${safeDest.slice(0, 90)}.`,
      type: 'journey',
      isRead: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    if (canMirrorToBackend()) {
      const expectedMinutes = Math.max(
        5,
        Math.round((params.expectedArrivalAt - Date.now()) / 60000)
      );
      void apiFetch('/api/user/journeys', {
        method: 'POST',
        body: JSON.stringify({ ...params, id, expectedMinutes }),
      }).catch(() => {});
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateJourneyStatus(params: {
  journey: Journey;
  status: 'arrived' | 'overdue' | 'ended';
}): Promise<void> {
  if (
    isUsingBackendUserMode(Boolean(auth.currentUser)) ||
    isBackendOnlyGroup(params.journey.groupId)
  ) {
    await apiFetch(`/api/user/journeys/${encodeURIComponent(params.journey.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: params.status }),
    });
    notifyBackendWorkspaceRefresh();
    return;
  }
  const path = `journeys/${params.journey.id}`;
  try {
    const isTerminal = params.status === 'arrived' || params.status === 'ended';
    let hasMemberRecord = false;
    if (isTerminal && params.journey.groupId) {
      try {
        const mSnap = await getDoc(
          doc(db, 'familyGroups', params.journey.groupId, 'members', params.journey.userId)
        );
        hasMemberRecord = mSnap.exists();
      } catch {
        hasMemberRecord = false;
      }
    }

    const batch = writeBatch(db);

    batch.update(doc(db, 'journeys', params.journey.id), {
      status: params.status,
      ...(isTerminal ? { completedAt: serverTimestamp() } : {}),
      updatedAt: serverTimestamp(),
    });

    if (hasMemberRecord) {
      batch.update(
        doc(db, 'familyGroups', params.journey.groupId, 'members', params.journey.userId),
        {
          safetyStatus: 'safe',
          updatedAt: serverTimestamp(),
        }
      );
    }

    const notifId = generateId('notif');
    const title =
      params.status === 'arrived'
        ? 'Safe Arrival Confirmed'
        : params.status === 'overdue'
        ? 'Journey Check-In Overdue'
        : 'Journey Ended';
    const message =
      params.status === 'arrived'
        ? `${params.journey.userName} confirmed safe arrival at ${params.journey.destinationLabel}.`
        : params.status === 'overdue'
        ? `${params.journey.userName}'s journey to ${params.journey.destinationLabel} passed expected arrival time without check-in.`
        : `${params.journey.userName} ended their journey.`;

    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      userId: params.journey.userId,
      viewerUids: params.journey.viewerUids,
      title,
      message: message.slice(0, 400),
      type: 'journey',
      isRead: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    if (canMirrorToBackend()) {
      void apiFetch(`/api/user/journeys/${encodeURIComponent(params.journey.id)}?mirror=1`, {
        method: 'PATCH',
        body: JSON.stringify({ status: params.status }),
      }).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// Safe Zones
export function subscribeSafeZones(
  uid: string,
  onData: (zones: SafeZone[]) => void
): Unsubscribe {
  const path = 'safeZones';
  const q = query(
    collection(db, 'safeZones'),
    where('userId', '==', uid),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as SafeZone)),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function createSafeZone(params: {
  userId: string;
  name: string;
  category: SafeZoneCategory;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  notifyArrival: boolean;
  notifyDeparture: boolean;
}): Promise<string> {
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    const res = await apiFetch<{ safeZone: { id: string } }>('/api/user/safe-zones', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    notifyBackendWorkspaceRefresh();
    return res.safeZone.id;
  }
  const id = generateId('sz');
  const path = `safeZones/${id}`;
  try {
    await setDoc(doc(db, 'safeZones', id), {
      id,
      userId: params.userId,
      name: params.name.trim().slice(0, 80) || 'Safe Zone',
      category: params.category,
      latitude: params.latitude,
      longitude: params.longitude,
      radiusMeters: Math.min(5000, Math.max(50, Math.round(params.radiusMeters))),
      isEnabled: true,
      notifyArrival: params.notifyArrival,
      notifyDeparture: params.notifyDeparture,
      lastInsideState: 'unknown',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSafeZone(
  zoneId: string,
  updates: Partial<
    Pick<
      SafeZone,
      | 'name'
      | 'category'
      | 'latitude'
      | 'longitude'
      | 'radiusMeters'
      | 'isEnabled'
      | 'notifyArrival'
      | 'notifyDeparture'
      | 'lastInsideState'
    >
  >
): Promise<void> {
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    await apiFetch(`/api/user/safe-zones/${encodeURIComponent(zoneId)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    notifyBackendWorkspaceRefresh();
    return;
  }
  const path = `safeZones/${zoneId}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    for (const [k, v] of Object.entries(updates)) {
      if (v === undefined) continue;
      if (k === 'name' && typeof v === 'string') {
        const trimmed = v.trim().slice(0, 80);
        if (trimmed) clean[k] = trimmed;
      } else if (k === 'radiusMeters' && typeof v === 'number' && Number.isFinite(v)) {
        clean[k] = Math.min(5000, Math.max(50, Math.round(v)));
      } else {
        clean[k] = v;
      }
    }
    await updateDoc(doc(db, 'safeZones', zoneId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSafeZone(zoneId: string): Promise<void> {
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    await apiFetch(`/api/user/safe-zones/${encodeURIComponent(zoneId)}`, {
      method: 'DELETE',
    });
    notifyBackendWorkspaceRefresh();
    return;
  }
  const path = `safeZones/${zoneId}`;
  try {
    await deleteDoc(doc(db, 'safeZones', zoneId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Safe Zone Entry/Exit History
export function subscribeSafeZoneHistory(
  uid: string,
  onData: (events: SafeZoneHistoryEvent[]) => void
): Unsubscribe {
  const path = 'safeZoneHistory';
  const q = query(collection(db, 'safeZoneHistory'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => d.data() as SafeZoneHistoryEvent);
      items.sort((a, b) => {
        const msA = a.recordedAt?.toMillis?.() ?? 0;
        const msB = b.recordedAt?.toMillis?.() ?? 0;
        return msB - msA;
      });
      onData(items.slice(0, 100));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function recordSafeZoneHistoryEvent(params: {
  userId: string;
  zoneId: string;
  zoneName: string;
  zoneCategory: SafeZoneCategory;
  eventType: SafeZoneHistoryEventType;
  latitude?: number;
  longitude?: number;
}): Promise<string> {
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    const res = await apiFetch<{ event: { id: string } }>('/api/user/safe-zone-history', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    notifyBackendWorkspaceRefresh();
    return res.event.id;
  }
  const id = generateId('sze');
  const path = `safeZoneHistory/${id}`;
  try {
    await setDoc(doc(db, 'safeZoneHistory', id), {
      id,
      userId: params.userId,
      zoneId: params.zoneId.trim().slice(0, 128),
      zoneName: params.zoneName.trim().slice(0, 80) || 'Safe Zone',
      zoneCategory: params.zoneCategory,
      eventType: params.eventType,
      ...(typeof params.latitude === 'number' && Number.isFinite(params.latitude)
        ? { latitude: params.latitude }
        : {}),
      ...(typeof params.longitude === 'number' && Number.isFinite(params.longitude)
        ? { longitude: params.longitude }
        : {}),
      recordedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function clearSafeZoneHistory(events: SafeZoneHistoryEvent[]): Promise<void> {
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    await apiFetch('/api/user/safe-zone-history', {
      method: 'DELETE',
    });
    notifyBackendWorkspaceRefresh();
    return;
  }
  if (events.length === 0) return;
  const path = 'safeZoneHistory';
  try {
    for (let i = 0; i < events.length; i += 450) {
      const batch = writeBatch(db);
      for (const ev of events.slice(i, i + 450)) {
        batch.delete(doc(db, 'safeZoneHistory', ev.id));
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Device Battery Usage History
export function subscribeBatteryHistory(
  uid: string,
  onData: (samples: BatteryHistorySample[]) => void
): Unsubscribe {
  const path = 'batteryHistory';
  const q = query(collection(db, 'batteryHistory'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      const items = snap.docs
        .map((d) => d.data() as BatteryHistorySample)
        .filter((s) => {
          const ms = s.recordedAt?.toMillis?.();
          return ms === undefined || ms >= cutoff;
        });
      items.sort((a, b) => {
        const msA = a.recordedAt?.toMillis?.() ?? Date.now();
        const msB = b.recordedAt?.toMillis?.() ?? Date.now();
        return msA - msB;
      });
      onData(items.slice(-200));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function recordBatteryHistorySample(params: {
  userId: string;
  level: number;
  charging: boolean;
}): Promise<string> {
  const safeLevel = Math.min(100, Math.max(0, Math.round(params.level)));
  const safeCharging = Boolean(params.charging);
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    const res = await apiFetch<{ sample: { id: string } }>('/api/user/battery-history', {
      method: 'POST',
      body: JSON.stringify({ level: safeLevel, charging: safeCharging }),
    });
    notifyBackendWorkspaceRefresh();
    return res.sample.id;
  }
  const id = generateId('bat');
  const path = `batteryHistory/${id}`;
  try {
    await setDoc(doc(db, 'batteryHistory', id), {
      id,
      userId: params.userId,
      level: safeLevel,
      charging: safeCharging,
      recordedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function clearBatteryHistory(samples: BatteryHistorySample[]): Promise<void> {
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    await apiFetch('/api/user/battery-history', {
      method: 'DELETE',
    });
    notifyBackendWorkspaceRefresh();
    return;
  }
  if (samples.length === 0) return;
  const path = 'batteryHistory';
  try {
    for (let i = 0; i < samples.length; i += 450) {
      const batch = writeBatch(db);
      for (const s of samples.slice(i, i + 450)) {
        batch.delete(doc(db, 'batteryHistory', s.id));
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// Emergency Contacts
export function subscribeEmergencyContacts(
  uid: string,
  onData: (contacts: EmergencyContact[]) => void
): Unsubscribe {
  const path = 'emergencyContacts';
  const q = query(
    collection(db, 'emergencyContacts'),
    where('userId', '==', uid),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as EmergencyContact)),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function addEmergencyContact(params: {
  userId: string;
  name: string;
  email?: string;
  phone?: string;
  relationship: string;
  source: 'manual' | 'google_contacts';
}): Promise<string> {
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    const res = await apiFetch<{ contact: { id: string } }>('/api/user/emergency-contacts', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    notifyBackendWorkspaceRefresh();
    return res.contact.id;
  }
  const id = generateId('ec');
  const path = `emergencyContacts/${id}`;
  try {
    await setDoc(doc(db, 'emergencyContacts', id), {
      id,
      userId: params.userId,
      name: params.name.trim().slice(0, 100),
      ...(params.email?.trim() ? { email: params.email.trim().slice(0, 150) } : {}),
      ...(params.phone?.trim() ? { phone: params.phone.trim().slice(0, 32) } : {}),
      relationship: params.relationship.trim().slice(0, 60) || 'Trusted Contact',
      source: params.source,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteEmergencyContact(contactId: string): Promise<void> {
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    await apiFetch(`/api/user/emergency-contacts/${encodeURIComponent(contactId)}`, {
      method: 'DELETE',
    });
    notifyBackendWorkspaceRefresh();
    return;
  }
  const path = `emergencyContacts/${contactId}`;
  try {
    await deleteDoc(doc(db, 'emergencyContacts', contactId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// SOS Alerts
export function subscribeSosAlerts(
  uid: string,
  onData: (alerts: SosAlert[]) => void
): Unsubscribe {
  const path = 'sosAlerts';
  const q = query(
    collection(db, 'sosAlerts'),
    where('viewerUids', 'array-contains', uid),
    orderBy('activatedAt', 'desc')
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as SosAlert)),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function activateSosAlert(params: {
  userId: string;
  userName: string;
  groupId: string;
  viewerUids: string[];
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  message: string;
}): Promise<string> {
  if (
    isUsingBackendUserMode(Boolean(auth.currentUser)) ||
    isBackendOnlyGroup(params.groupId)
  ) {
    const res = await apiFetch<{ alert: { id: string } }>('/api/user/sos-alerts', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    notifyBackendWorkspaceRefresh();
    return res.alert.id;
  }
  const id = generateId('sos');
  const path = `sosAlerts/${id}`;
  try {
    const viewers = Array.from(new Set([params.userId, ...params.viewerUids])).slice(0, 25);
    const safeUserName = params.userName.trim().slice(0, 100) || 'TrustSphere User';
    const safeMessage =
      params.message.trim().slice(0, 400) || 'Emergency SOS triggered via TrustSphere.';

    let hasMemberRecord = false;
    if (params.groupId) {
      try {
        const mSnap = await getDoc(doc(db, 'familyGroups', params.groupId, 'members', params.userId));
        hasMemberRecord = mSnap.exists();
      } catch {
        hasMemberRecord = false;
      }
    }

    const batch = writeBatch(db);

    batch.set(doc(db, 'sosAlerts', id), {
      id,
      userId: params.userId,
      userName: safeUserName,
      groupId: params.groupId,
      viewerUids: viewers,
      ...(typeof params.latitude === 'number' && Number.isFinite(params.latitude) ? { latitude: params.latitude } : {}),
      ...(typeof params.longitude === 'number' && Number.isFinite(params.longitude) ? { longitude: params.longitude } : {}),
      ...(typeof params.accuracy === 'number' && Number.isFinite(params.accuracy) ? { accuracy: params.accuracy } : {}),
      message: safeMessage,
      status: 'active',
      acknowledgedBy: [],
      emailDispatched: false,
      activatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (hasMemberRecord) {
      batch.update(doc(db, 'familyGroups', params.groupId, 'members', params.userId), {
        safetyStatus: 'sos',
        updatedAt: serverTimestamp(),
      });
    }

    const notifId = generateId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      userId: params.userId,
      viewerUids: viewers,
      title: 'Emergency SOS Activated',
      message: `${safeUserName} triggered an SOS alert: ${safeMessage.slice(0, 220)}`,
      type: 'sos',
      isRead: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    if (canMirrorToBackend()) {
      void apiFetch('/api/user/sos-alerts', {
        method: 'POST',
        body: JSON.stringify({ ...params, id }),
      }).catch(() => {});
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function markSosEmailDispatched(alertId: string): Promise<void> {
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    return;
  }
  const path = `sosAlerts/${alertId}`;
  try {
    await updateDoc(doc(db, 'sosAlerts', alertId), {
      emailDispatched: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function acknowledgeSosAlert(alert: SosAlert, uid: string): Promise<void> {
  if (
    isUsingBackendUserMode(Boolean(auth.currentUser)) ||
    isBackendOnlyGroup(alert.groupId)
  ) {
    await apiFetch(`/api/user/sos-alerts/${encodeURIComponent(alert.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ action: 'acknowledge' }),
    });
    notifyBackendWorkspaceRefresh();
    return;
  }
  const path = `sosAlerts/${alert.id}`;
  try {
    const updatedAcks = Array.from(new Set([...alert.acknowledgedBy, uid])).slice(0, 25);
    await updateDoc(doc(db, 'sosAlerts', alert.id), {
      status: 'acknowledged',
      acknowledgedBy: updatedAcks,
      updatedAt: serverTimestamp(),
    });
    if (canMirrorToBackend()) {
      void apiFetch(`/api/user/sos-alerts/${encodeURIComponent(alert.id)}?mirror=1`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'acknowledge' }),
      }).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function resolveOrCancelSosAlert(
  alert: SosAlert,
  status: 'resolved' | 'cancelled'
): Promise<void> {
  if (
    isUsingBackendUserMode(Boolean(auth.currentUser)) ||
    isBackendOnlyGroup(alert.groupId)
  ) {
    await apiFetch(`/api/user/sos-alerts/${encodeURIComponent(alert.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ action: status === 'resolved' ? 'resolve' : 'cancel' }),
    });
    notifyBackendWorkspaceRefresh();
    return;
  }
  const path = `sosAlerts/${alert.id}`;
  try {
    let hasMemberRecord = false;
    if (alert.groupId) {
      try {
        const mSnap = await getDoc(
          doc(db, 'familyGroups', alert.groupId, 'members', alert.userId)
        );
        hasMemberRecord = mSnap.exists();
      } catch {
        hasMemberRecord = false;
      }
    }

    const batch = writeBatch(db);
    batch.update(doc(db, 'sosAlerts', alert.id), {
      status,
      resolvedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (hasMemberRecord) {
      batch.update(doc(db, 'familyGroups', alert.groupId, 'members', alert.userId), {
        safetyStatus: 'safe',
        updatedAt: serverTimestamp(),
      });
    }
    const notifId = generateId('notif');
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      userId: alert.userId,
      viewerUids: alert.viewerUids,
      title: status === 'resolved' ? 'SOS Alert Resolved' : 'SOS Alert Cancelled',
      message: `${alert.userName} marked the SOS alert as ${status}.`.slice(0, 400),
      type: 'sos',
      isRead: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    if (canMirrorToBackend()) {
      void apiFetch(`/api/user/sos-alerts/${encodeURIComponent(alert.id)}?mirror=1`, {
        method: 'PATCH',
        body: JSON.stringify({ action: status === 'resolved' ? 'resolve' : 'cancel' }),
      }).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// Notifications
export function subscribeNotifications(
  uid: string,
  onData: (items: NotificationItem[]) => void
): Unsubscribe {
  const path = 'notifications';
  const q = query(
    collection(db, 'notifications'),
    where('viewerUids', 'array-contains', uid),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as NotificationItem)),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function createNotification(params: {
  userId: string;
  viewerUids: string[];
  title: string;
  message: string;
  type: NotificationType;
}): Promise<void> {
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    await apiFetch('/api/user/notifications', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    notifyBackendWorkspaceRefresh();
    return;
  }
  const id = generateId('notif');
  const path = `notifications/${id}`;
  try {
    await setDoc(doc(db, 'notifications', id), {
      id,
      userId: params.userId,
      viewerUids: Array.from(new Set([params.userId, ...params.viewerUids])).slice(0, 25),
      title: params.title.trim().slice(0, 120) || 'TrustSphere Alert',
      message: params.message.trim().slice(0, 400) || 'Safety notification update.',
      type: params.type,
      isRead: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    await apiFetch(`/api/user/notifications/${encodeURIComponent(notificationId)}/read`, {
      method: 'PATCH',
    });
    notifyBackendWorkspaceRefresh();
    return;
  }
  const path = `notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      isRead: true,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// AI Conversation History
export function subscribeAiConversation(
  uid: string,
  onData: (messages: AiConversationMessage[]) => void
): Unsubscribe {
  const path = 'aiConversations';
  const q = query(
    collection(db, 'aiConversations'),
    where('userId', '==', uid),
    orderBy('createdAt', 'asc')
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as AiConversationMessage)),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function saveAiMessage(params: {
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  language: LanguageCode;
  modelUsed: string;
}): Promise<string> {
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    const res = await apiFetch<{ message: { id: string } }>('/api/user/ai-messages', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    notifyBackendWorkspaceRefresh();
    return res.message.id;
  }
  const id = generateId('ai');
  const path = `aiConversations/${id}`;
  try {
    await setDoc(doc(db, 'aiConversations', id), {
      id,
      userId: params.userId,
      role: params.role,
      content: params.content.trim().slice(0, 6000) || 'Message',
      language: params.language,
      modelUsed: params.modelUsed.trim().slice(0, 80) || 'gemini-2.5-flash',
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function clearAiConversation(messages: AiConversationMessage[]): Promise<void> {
  if (messages.length === 0) return;
  if (isUsingBackendUserMode(Boolean(auth.currentUser))) {
    return;
  }
  const path = 'aiConversations';
  try {
    for (let i = 0; i < messages.length; i += 450) {
      const batch = writeBatch(db);
      for (const msg of messages.slice(i, i + 450)) {
        batch.delete(doc(db, 'aiConversations', msg.id));
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
