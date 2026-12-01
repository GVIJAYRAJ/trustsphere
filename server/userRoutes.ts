import crypto from 'crypto';
import { Router, type Response } from 'express';
import { requireAuth, requireNormalUser, type AuthenticatedRequest } from './middleware.ts';
import { sanitizePublicUser } from './security.ts';
import { getStore, persistStore } from './store.ts';
import type {
  AbuseReportRecord,
  BackendAiMessage,
  BackendBatterySample,
  BackendEmergencyContact,
  BackendFamilyGroup,
  BackendJourney,
  BackendNotification,
  BackendSafeZone,
  BackendSafeZoneHistoryEvent,
  BackendSosAlert,
  CommunitySafetyReportRecord,
} from './types.ts';

function makeInviteCode(): string {
  return `SC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export function createUserRouter(): Router {
  const router = Router();
  router.use(requireAuth, requireNormalUser);

  // GET /api/user/bootstrap/ — returns full normal SafeCircle workspace data for authenticated user
  router.get('/bootstrap', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();

    const groups = Object.values(store.familyGroups).filter((g) =>
      g.memberUids.includes(user.id)
    );
    const requestedGroupId =
      typeof req.query.activeGroupId === 'string' ? req.query.activeGroupId.trim() : '';
    const activeGroup =
      (requestedGroupId && groups.find((g) => g.id === requestedGroupId)) ||
      (user.active_group_id && groups.find((g) => g.id === user.active_group_id)) ||
      groups[0] ||
      null;

    const journeys = Object.values(store.journeys)
      .filter((j) => j.userId === user.id || j.viewerUids.includes(user.id))
      .sort((a, b) => b.startedAt - a.startedAt);

    const safeZones = Object.values(store.safeZones)
      .filter((z) => z.userId === user.id)
      .sort((a, b) => b.createdAt - a.createdAt);

    const safeZoneHistory = Object.values(store.safeZoneHistory || {})
      .filter((e) => e.userId === user.id)
      .sort((a, b) => b.recordedAt - a.recordedAt)
      .slice(0, 100);

    const twentyFourHoursAgo = Date.now() - 24 * 60 * 60 * 1000;
    const batteryHistory = Object.values(store.batteryHistory || {})
      .filter((b) => b.userId === user.id && b.recordedAt >= twentyFourHoursAgo)
      .sort((a, b) => a.recordedAt - b.recordedAt)
      .slice(-200);

    const emergencyContacts = Object.values(store.emergencyContacts)
      .filter((c) => c.userId === user.id)
      .sort((a, b) => b.createdAt - a.createdAt);

    const sosAlerts = Object.values(store.sosAlerts)
      .filter((a) => a.userId === user.id || a.viewerUids.includes(user.id))
      .sort((a, b) => b.activatedAt - a.activatedAt);

    const notifications = Object.values(store.notifications)
      .filter((n) => n.userId === user.id || n.viewerUids.includes(user.id))
      .sort((a, b) => b.createdAt - a.createdAt);

    const aiMessages = Object.values(store.aiConversations)
      .filter((m) => m.userId === user.id)
      .sort((a, b) => a.createdAt - b.createdAt);

    res.json({
      user: sanitizePublicUser(user),
      groups: groups.map((g) => ({
        id: g.id,
        groupName: g.groupName,
        createdBy: g.createdBy,
        inviteCode: g.inviteCode,
        memberUids: g.memberUids,
        createdAt: g.createdAt,
        updatedAt: g.updatedAt,
      })),
      members: activeGroup
        ? Object.values(activeGroup.members).map((m) => ({
            ...m,
            firebaseUid: m.firebaseUid || store.users[m.uid]?.firebase_uid,
          }))
        : [],
      journeys,
      safeZones,
      safeZoneHistory,
      batteryHistory,
      emergencyContacts,
      sosAlerts,
      notifications,
      aiMessages,
    });
  });

  // PATCH /api/user/profile/ — users can NEVER update role, is_active, or is_verified
  router.patch('/profile', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const body = req.body as Record<string, unknown>;

    if ('role' in body || 'is_active' in body || 'is_verified' in body) {
      res.status(403).json({
        error: 'Users cannot modify their own role, verification, or account activation status.',
      });
      return;
    }

    if (typeof body.fullName === 'string' && body.fullName.trim()) {
      user.full_name = body.fullName.trim().slice(0, 100);
    }
    if (typeof body.phoneNumber === 'string') {
      user.phone_number = body.phoneNumber.trim().slice(0, 32);
    }
    if (body.preferredLanguage === 'en' || body.preferredLanguage === 'ta') {
      user.preferred_language = body.preferredLanguage;
    }
    if (typeof body.activeGroupId === 'string') {
      user.active_group_id = body.activeGroupId.slice(0, 128);
    }
    if (typeof body.notifySafeZones === 'boolean') user.notify_safe_zones = body.notifySafeZones;
    if (typeof body.notifyJourneys === 'boolean') user.notify_journeys = body.notifyJourneys;
    if (typeof body.notifySos === 'boolean') user.notify_sos = body.notifySos;
    if (typeof body.notifyLowBattery === 'boolean') user.notify_low_battery = body.notifyLowBattery;
    if (typeof body.hideAddressOnLockScreen === 'boolean') {
      user.hide_address_on_lock_screen = body.hideAddressOnLockScreen;
    }

    user.updated_at = new Date().toISOString();
    persistStore();
    res.json({ user: sanitizePublicUser(user) });
  });

  // Family Group creation (supports deterministic id/inviteCode mirror from Firestore-authenticated users)
  router.post('/family-groups', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const {
      id: requestedId,
      inviteCode: requestedInviteCode,
      groupName,
      latitude,
      longitude,
      accuracy,
      batteryLevel,
      batteryCharging,
    } = req.body as {
      id?: string;
      inviteCode?: string;
      groupName?: string;
      latitude?: number;
      longitude?: number;
      accuracy?: number;
      batteryLevel?: number;
      batteryCharging?: boolean;
    };
    if (!groupName || typeof groupName !== 'string' || !groupName.trim()) {
      res.status(400).json({ error: 'Family group name is required.' });
      return;
    }
    const store = getStore();
    const now = Date.now();
    const validCustomId =
      user.auth_provider === 'google' &&
      typeof requestedId === 'string' &&
      /^[a-zA-Z0-9_\-]{4,64}$/.test(requestedId.trim())
        ? requestedId.trim()
        : null;
    const validCustomCode =
      user.auth_provider === 'google' &&
      typeof requestedInviteCode === 'string' &&
      /^[A-Z0-9_\-]{4,32}$/.test(requestedInviteCode.trim().toUpperCase())
        ? requestedInviteCode.trim().toUpperCase()
        : null;

    const id = validCustomId || `grp-${crypto.randomUUID().slice(0, 12)}`;
    const inviteCode = validCustomCode || makeInviteCode();

    const hasCoords =
      typeof latitude === 'number' &&
      Number.isFinite(latitude) &&
      typeof longitude === 'number' &&
      Number.isFinite(longitude);

    const existing = store.familyGroups[id];
    if (existing) {
      if (existing.createdBy === user.id || existing.memberUids.includes(user.id)) {
        if (!existing.memberUids.includes(user.id)) existing.memberUids.push(user.id);
        const cur = existing.members[user.id];
        existing.members[user.id] = {
          ...(cur || {
            uid: user.id,
            groupId: id,
            role: existing.createdBy === user.id ? 'admin' : 'member',
            sharingEnabled: true,
            sharingDuration: 'manual',
            safetyStatus: 'safe',
            joinedAt: now,
          }),
          firebaseUid: user.firebase_uid,
          displayName: user.full_name,
          photoURL: user.photo_url,
          ...(hasCoords ? { latitude, longitude, locationUpdatedAt: now } : {}),
          ...(typeof accuracy === 'number' && Number.isFinite(accuracy) ? { accuracy } : {}),
          ...(typeof batteryLevel === 'number' && Number.isFinite(batteryLevel)
            ? {
                batteryLevel: Math.min(100, Math.max(0, Math.round(batteryLevel))),
                batteryUpdatedAt: now,
              }
            : {}),
          ...(typeof batteryCharging === 'boolean' ? { batteryCharging } : {}),
          updatedAt: now,
        };
        existing.updatedAt = now;
        persistStore();
        res.status(200).json({ group: existing });
        return;
      }
    }

    const grp: BackendFamilyGroup = {
      id,
      groupName: groupName.trim().slice(0, 80),
      createdBy: user.id,
      inviteCode,
      memberUids: [user.id],
      members: {
        [user.id]: {
          uid: user.id,
          firebaseUid: user.firebase_uid,
          groupId: id,
          displayName: user.full_name,
          photoURL: user.photo_url,
          role: 'admin',
          sharingEnabled: true,
          sharingDuration: 'manual',
          ...(hasCoords ? { latitude, longitude, locationUpdatedAt: now } : {}),
          ...(typeof accuracy === 'number' && Number.isFinite(accuracy) ? { accuracy } : {}),
          ...(typeof batteryLevel === 'number' && Number.isFinite(batteryLevel)
            ? {
                batteryLevel: Math.min(100, Math.max(0, Math.round(batteryLevel))),
                batteryUpdatedAt: now,
              }
            : {}),
          ...(typeof batteryCharging === 'boolean' ? { batteryCharging } : {}),
          safetyStatus: 'safe',
          joinedAt: now,
          updatedAt: now,
        },
      },
      createdAt: now,
      updatedAt: now,
    };

    store.familyGroups[id] = grp;
    user.active_group_id = id;
    user.updated_at = new Date().toISOString();
    persistStore();
    res.status(201).json({ group: grp });
  });

  // Mirror Firestore-backed Family Circles & live GPS from Google Sign-In users so Email/Phone mobile members sync seamlessly
  router.post('/family-groups/mirror', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    if (user.auth_provider !== 'google') {
      res.json({ ok: true, skipped: true });
      return;
    }

    const {
      groups: incomingGroups,
      activeGroupId,
      sharingEnabled,
      sharingDuration,
      latitude,
      longitude,
      accuracy,
      batteryLevel,
      batteryCharging,
      safetyStatus,
    } = req.body as {
      groups?: Array<{
        id?: string;
        groupName?: string;
        inviteCode?: string;
        createdBy?: string;
      }>;
      activeGroupId?: string;
      sharingEnabled?: boolean;
      sharingDuration?: '15m' | '1h' | '4h' | 'manual' | 'off';
      latitude?: number;
      longitude?: number;
      accuracy?: number;
      batteryLevel?: number;
      batteryCharging?: boolean;
      safetyStatus?: 'safe' | 'in_journey' | 'sos' | 'offline';
    };

    if (!Array.isArray(incomingGroups)) {
      res.status(400).json({ error: 'groups array is required.' });
      return;
    }

    const store = getStore();
    const now = Date.now();
    const hasCoords =
      typeof latitude === 'number' &&
      Number.isFinite(latitude) &&
      typeof longitude === 'number' &&
      Number.isFinite(longitude);

    for (const g of incomingGroups.slice(0, 20)) {
      if (!g || typeof g.id !== 'string' || typeof g.inviteCode !== 'string' || typeof g.groupName !== 'string') {
        continue;
      }
      const id = g.id.trim();
      const inviteCode = g.inviteCode.trim().toUpperCase();
      if (!/^[a-zA-Z0-9_\-]{4,64}$/.test(id) || !/^[A-Z0-9_\-]{4,32}$/.test(inviteCode)) {
        continue;
      }
      const isCreator = Boolean(user.firebase_uid && g.createdBy === user.firebase_uid);
      let grp = store.familyGroups[id];
      if (!grp) {
        grp = {
          id,
          groupName: g.groupName.trim().slice(0, 80) || 'Family Circle',
          createdBy: isCreator ? user.id : g.createdBy?.slice(0, 128) || user.id,
          inviteCode,
          memberUids: [user.id],
          members: {},
          createdAt: now,
          updatedAt: now,
        };
        store.familyGroups[id] = grp;
      } else {
        grp.groupName = g.groupName.trim().slice(0, 80) || grp.groupName;
        grp.inviteCode = inviteCode;
        if (!grp.memberUids.includes(user.id) && grp.memberUids.length < 25) {
          grp.memberUids.push(user.id);
        }
        grp.updatedAt = now;
      }

      const prevMember = grp.members[user.id];
      const applyLive = !activeGroupId || activeGroupId === id;
      grp.members[user.id] = {
        uid: user.id,
        firebaseUid: user.firebase_uid,
        groupId: id,
        displayName: user.full_name,
        photoURL: user.photo_url,
        role: isCreator ? 'admin' : prevMember?.role || 'member',
        sharingEnabled:
          applyLive && typeof sharingEnabled === 'boolean'
            ? sharingEnabled
            : prevMember?.sharingEnabled ?? true,
        sharingDuration:
          applyLive && sharingDuration
            ? sharingDuration
            : prevMember?.sharingDuration ?? 'manual',
        sharingExpiresAt: prevMember?.sharingExpiresAt,
        latitude: applyLive && hasCoords ? latitude : prevMember?.latitude,
        longitude: applyLive && hasCoords ? longitude : prevMember?.longitude,
        accuracy:
          applyLive && typeof accuracy === 'number' && Number.isFinite(accuracy)
            ? accuracy
            : prevMember?.accuracy,
        locationUpdatedAt:
          applyLive && hasCoords ? now : prevMember?.locationUpdatedAt,
        batteryLevel:
          applyLive && typeof batteryLevel === 'number' && Number.isFinite(batteryLevel)
            ? Math.min(100, Math.max(0, Math.round(batteryLevel)))
            : prevMember?.batteryLevel,
        batteryCharging:
          applyLive && typeof batteryCharging === 'boolean'
            ? batteryCharging
            : prevMember?.batteryCharging,
        batteryUpdatedAt:
          applyLive && typeof batteryLevel === 'number' ? now : prevMember?.batteryUpdatedAt,
        safetyStatus:
          applyLive && safetyStatus ? safetyStatus : prevMember?.safetyStatus ?? 'safe',
        joinedAt: prevMember?.joinedAt ?? now,
        updatedAt: now,
      };
    }

    if (activeGroupId && store.familyGroups[activeGroupId]) {
      user.active_group_id = activeGroupId;
    }
    persistStore();
    res.json({ ok: true });
  });

  // Join family group by strict invite code (Joining ID)
  router.post('/family-groups/join', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const {
      inviteCode,
      groupId: mirrorGroupId,
      groupName: mirrorGroupName,
      latitude,
      longitude,
      accuracy,
      batteryLevel,
      batteryCharging,
    } = req.body as {
      inviteCode?: string;
      groupId?: string;
      groupName?: string;
      latitude?: number;
      longitude?: number;
      accuracy?: number;
      batteryLevel?: number;
      batteryCharging?: boolean;
    };
    if (!inviteCode || typeof inviteCode !== 'string') {
      res.status(400).json({ error: 'Joining ID is required.' });
      return;
    }
    const code = inviteCode.trim().toUpperCase();
    if (!/^[A-Z0-9_\-]{4,32}$/.test(code)) {
      res.status(400).json({
        error: 'Invalid Joining ID format. Please enter a valid invitation code (e.g. SC-7K4M2P).',
      });
      return;
    }
    const store = getStore();
    let grp = Object.values(store.familyGroups).find((g) => g.inviteCode === code);

    // If Google user verified this Joining ID in Firestore before the creator mirrored it, create the mirror cleanly
    if (
      !grp &&
      user.auth_provider === 'google' &&
      typeof mirrorGroupId === 'string' &&
      /^[a-zA-Z0-9_\-]{4,64}$/.test(mirrorGroupId.trim())
    ) {
      const nowInit = Date.now();
      const safeId = mirrorGroupId.trim();
      grp = {
        id: safeId,
        groupName:
          typeof mirrorGroupName === 'string' && mirrorGroupName.trim()
            ? mirrorGroupName.trim().slice(0, 80)
            : 'Family Circle',
        createdBy: user.id,
        inviteCode: code,
        memberUids: [],
        members: {},
        createdAt: nowInit,
        updatedAt: nowInit,
      };
      store.familyGroups[safeId] = grp;
    }

    if (!grp) {
      res.status(404).json({
        error: 'Invalid Joining ID. Please enter the exact active invitation code.',
      });
      return;
    }

    const now = Date.now();
    const hasCoords =
      typeof latitude === 'number' &&
      Number.isFinite(latitude) &&
      typeof longitude === 'number' &&
      Number.isFinite(longitude);

    if (!grp.memberUids.includes(user.id)) {
      if (grp.memberUids.length >= 25) {
        res.status(400).json({ error: 'This Family Circle has reached its maximum size.' });
        return;
      }
      grp.memberUids.push(user.id);
      grp.members[user.id] = {
        uid: user.id,
        firebaseUid: user.firebase_uid,
        groupId: grp.id,
        displayName: user.full_name,
        photoURL: user.photo_url,
        role: 'member',
        sharingEnabled: true,
        sharingDuration: 'manual',
        ...(hasCoords ? { latitude, longitude, locationUpdatedAt: now } : {}),
        ...(typeof accuracy === 'number' && Number.isFinite(accuracy) ? { accuracy } : {}),
        ...(typeof batteryLevel === 'number' && Number.isFinite(batteryLevel)
          ? {
              batteryLevel: Math.min(100, Math.max(0, Math.round(batteryLevel))),
              batteryUpdatedAt: now,
            }
          : {}),
        ...(typeof batteryCharging === 'boolean' ? { batteryCharging } : {}),
        safetyStatus: 'safe',
        joinedAt: now,
        updatedAt: now,
      };
      grp.updatedAt = now;

      const notifId = `ntf-${crypto.randomUUID().slice(0, 12)}`;
      store.notifications[notifId] = {
        id: notifId,
        userId: user.id,
        viewerUids: [...grp.memberUids],
        title: 'Family Member Joined',
        message: `${user.full_name} joined ${grp.groupName} and enabled live location sharing.`,
        type: 'invitation',
        isRead: false,
        createdAt: now,
      };
    } else if (grp.members[user.id]) {
      const existing = grp.members[user.id];
      existing.firebaseUid = user.firebase_uid || existing.firebaseUid;
      existing.sharingEnabled = true;
      existing.sharingDuration = 'manual';
      existing.sharingExpiresAt = undefined;
      if (hasCoords) {
        existing.latitude = latitude;
        existing.longitude = longitude;
        existing.locationUpdatedAt = now;
      }
      if (typeof accuracy === 'number' && Number.isFinite(accuracy)) {
        existing.accuracy = accuracy;
      }
      if (typeof batteryLevel === 'number' && Number.isFinite(batteryLevel)) {
        existing.batteryLevel = Math.min(100, Math.max(0, Math.round(batteryLevel)));
        existing.batteryUpdatedAt = now;
      }
      if (typeof batteryCharging === 'boolean') {
        existing.batteryCharging = batteryCharging;
      }
      existing.updatedAt = now;
      grp.updatedAt = now;
    }

    user.active_group_id = grp.id;
    user.updated_at = new Date().toISOString();
    persistStore();
    res.json({ groupId: grp.id, groupName: grp.groupName });
  });

  // Update my location sharing & battery in active group
  router.post('/family-groups/:id/sharing', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const grp = store.familyGroups[req.params.id];
    const isMirror = req.query.mirror === '1' && user.auth_provider === 'google';
    if (!grp || !grp.memberUids.includes(user.id)) {
      if (isMirror) {
        res.json({ ok: true, skipped: true });
        return;
      }
      res.status(403).json({ error: 'Not a member of this family circle.' });
      return;
    }

    const member = grp.members[user.id];
    if (!member) {
      if (isMirror) {
        res.json({ ok: true, skipped: true });
        return;
      }
      res.status(404).json({ error: 'Member record not found.' });
      return;
    }

    const {
      sharingEnabled,
      sharingDuration,
      latitude,
      longitude,
      accuracy,
      batteryLevel,
      batteryCharging,
      safetyStatus,
    } = req.body as {
      sharingEnabled?: boolean;
      sharingDuration?: '15m' | '1h' | '4h' | 'manual' | 'off';
      latitude?: number;
      longitude?: number;
      accuracy?: number;
      batteryLevel?: number;
      batteryCharging?: boolean;
      safetyStatus?: 'safe' | 'in_journey' | 'sos' | 'offline';
    };

    const now = Date.now();
    member.firebaseUid = user.firebase_uid || member.firebaseUid;
    if (typeof sharingEnabled === 'boolean') member.sharingEnabled = sharingEnabled;
    if (sharingDuration) {
      member.sharingDuration = sharingDuration;
      const durations: Record<string, number | undefined> = {
        '15m': now + 15 * 60 * 1000,
        '1h': now + 60 * 60 * 1000,
        '4h': now + 4 * 60 * 60 * 1000,
        manual: undefined,
        off: undefined,
      };
      member.sharingExpiresAt = member.sharingEnabled ? durations[sharingDuration] : undefined;
    }
    if (typeof latitude === 'number' && typeof longitude === 'number') {
      member.latitude = latitude;
      member.longitude = longitude;
      member.locationUpdatedAt = now;
    }
    if (typeof accuracy === 'number') member.accuracy = accuracy;
    if (typeof batteryLevel === 'number') {
      member.batteryLevel = Math.min(100, Math.max(0, Math.round(batteryLevel)));
      member.batteryUpdatedAt = now;
    }
    if (typeof batteryCharging === 'boolean') member.batteryCharging = batteryCharging;
    if (safetyStatus) member.safetyStatus = safetyStatus;
    member.updatedAt = now;
    grp.updatedAt = now;

    persistStore();
    res.json({ member });
  });

  // Safe Journeys
  router.post('/journeys', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const {
      id: requestedId,
      groupId,
      startLabel,
      destinationLabel,
      startLat,
      startLng,
      destLat,
      destLng,
      expectedMinutes = 30,
      notes,
    } = req.body as {
      id?: string;
      groupId?: string;
      startLabel?: string;
      destinationLabel?: string;
      startLat?: number;
      startLng?: number;
      destLat?: number;
      destLng?: number;
      expectedMinutes?: number;
      notes?: string;
    };

    if (!startLabel || !destinationLabel) {
      res.status(400).json({ error: 'Start and destination labels are required.' });
      return;
    }
    const grp = groupId ? store.familyGroups[groupId] : null;
    const viewerUids = grp && grp.memberUids.includes(user.id) ? [...grp.memberUids] : [user.id];
    const now = Date.now();
    const id =
      user.auth_provider === 'google' &&
      typeof requestedId === 'string' &&
      /^[a-zA-Z0-9_\-]{4,64}$/.test(requestedId.trim())
        ? requestedId.trim()
        : `jrn-${crypto.randomUUID().slice(0, 12)}`;

    const journey: BackendJourney = {
      id,
      userId: user.id,
      userName: user.full_name,
      groupId: grp?.id || '',
      viewerUids,
      startLabel: startLabel.slice(0, 200),
      destinationLabel: destinationLabel.slice(0, 200),
      startLat,
      startLng,
      destLat,
      destLng,
      expectedArrivalAt: now + Math.max(5, Number(expectedMinutes) || 30) * 60 * 1000,
      status: 'active',
      notes: notes?.slice(0, 300),
      startedAt: now,
      updatedAt: now,
    };

    store.journeys[id] = journey;
    if (grp?.members[user.id]) {
      grp.members[user.id].safetyStatus = 'in_journey';
      grp.members[user.id].updatedAt = now;
    }
    persistStore();
    res.status(201).json({ journey });
  });

  router.patch('/journeys/:id', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const journey = store.journeys[req.params.id];
    const isMirror = req.query.mirror === '1' && user.auth_provider === 'google';
    if (!journey || journey.userId !== user.id) {
      if (isMirror) {
        res.json({ ok: true, skipped: true });
        return;
      }
      res.status(404).json({ error: 'Journey not found.' });
      return;
    }
    const { status } = req.body as { status?: 'active' | 'arrived' | 'overdue' | 'ended' };
    if (!status || !['active', 'arrived', 'overdue', 'ended'].includes(status)) {
      res.status(400).json({ error: 'Invalid journey status.' });
      return;
    }
    const now = Date.now();
    journey.status = status;
    journey.updatedAt = now;
    if (status === 'arrived' || status === 'ended') {
      journey.completedAt = now;
      const grp = journey.groupId ? store.familyGroups[journey.groupId] : null;
      if (grp?.members[user.id]) {
        grp.members[user.id].safetyStatus = 'safe';
        grp.members[user.id].updatedAt = now;
      }
    }
    persistStore();
    res.json({ journey });
  });

  // Safe Zones
  router.post('/safe-zones', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const {
      name,
      category = 'custom',
      latitude,
      longitude,
      radiusMeters = 250,
      notifyArrival = true,
      notifyDeparture = true,
    } = req.body as Partial<BackendSafeZone>;

    if (!name || typeof latitude !== 'number' || typeof longitude !== 'number') {
      res.status(400).json({ error: 'Zone name and coordinates are required.' });
      return;
    }

    const now = Date.now();
    const id = `zone-${crypto.randomUUID().slice(0, 12)}`;
    const zone: BackendSafeZone = {
      id,
      userId: user.id,
      name: name.trim().slice(0, 80),
      category,
      latitude,
      longitude,
      radiusMeters: Math.min(5000, Math.max(50, Number(radiusMeters) || 250)),
      isEnabled: true,
      notifyArrival: Boolean(notifyArrival),
      notifyDeparture: Boolean(notifyDeparture),
      lastInsideState: 'unknown',
      createdAt: now,
      updatedAt: now,
    };

    const store = getStore();
    store.safeZones[id] = zone;
    persistStore();
    res.status(201).json({ safeZone: zone });
  });

  router.patch('/safe-zones/:id', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const zone = store.safeZones[req.params.id];
    if (!zone || zone.userId !== user.id) {
      res.status(404).json({ error: 'Safe Zone not found.' });
      return;
    }
    const { isEnabled, notifyArrival, notifyDeparture, lastInsideState } =
      req.body as Partial<BackendSafeZone>;
    if (typeof isEnabled === 'boolean') zone.isEnabled = isEnabled;
    if (typeof notifyArrival === 'boolean') zone.notifyArrival = notifyArrival;
    if (typeof notifyDeparture === 'boolean') zone.notifyDeparture = notifyDeparture;
    if (lastInsideState && ['inside', 'outside', 'unknown'].includes(lastInsideState)) {
      zone.lastInsideState = lastInsideState;
    }
    zone.updatedAt = Date.now();
    persistStore();
    res.json({ safeZone: zone });
  });

  router.delete('/safe-zones/:id', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const zone = store.safeZones[req.params.id];
    if (!zone || zone.userId !== user.id) {
      res.status(404).json({ error: 'Safe Zone not found.' });
      return;
    }
    delete store.safeZones[req.params.id];
    persistStore();
    res.json({ ok: true });
  });

  // Safe Zone Entry/Exit History
  router.post('/safe-zone-history', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const {
      zoneId,
      zoneName,
      zoneCategory = 'custom',
      eventType,
      latitude,
      longitude,
    } = req.body as Partial<BackendSafeZoneHistoryEvent>;

    if (
      !zoneId ||
      typeof zoneId !== 'string' ||
      !zoneName ||
      typeof zoneName !== 'string' ||
      (eventType !== 'entered' && eventType !== 'exited')
    ) {
      res.status(400).json({ error: 'Valid Safe Zone event details are required.' });
      return;
    }

    const validCategories = ['home', 'college', 'school', 'office', 'hospital', 'custom'];
    const safeCategory = validCategories.includes(zoneCategory) ? zoneCategory : 'custom';
    const id = `sze-${crypto.randomUUID().slice(0, 12)}`;
    const entry: BackendSafeZoneHistoryEvent = {
      id,
      userId: user.id,
      zoneId: zoneId.trim().slice(0, 128),
      zoneName: zoneName.trim().slice(0, 80) || 'Safe Zone',
      zoneCategory: safeCategory,
      eventType,
      ...(typeof latitude === 'number' && Number.isFinite(latitude) ? { latitude } : {}),
      ...(typeof longitude === 'number' && Number.isFinite(longitude) ? { longitude } : {}),
      recordedAt: Date.now(),
    };

    if (!store.safeZoneHistory) store.safeZoneHistory = {};
    store.safeZoneHistory[id] = entry;
    persistStore();
    res.status(201).json({ event: entry });
  });

  router.delete('/safe-zone-history', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    if (store.safeZoneHistory) {
      for (const [id, ev] of Object.entries(store.safeZoneHistory)) {
        if (ev.userId === user.id) {
          delete store.safeZoneHistory[id];
        }
      }
      persistStore();
    }
    res.json({ ok: true });
  });

  // Device Battery Usage History
  router.post('/battery-history', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const { level, charging } = req.body as Partial<BackendBatterySample>;

    if (
      typeof level !== 'number' ||
      !Number.isFinite(level) ||
      level < 0 ||
      level > 100 ||
      typeof charging !== 'boolean'
    ) {
      res.status(400).json({ error: 'Valid battery level (0-100) and charging boolean are required.' });
      return;
    }

    const now = Date.now();
    const id = `bat-${crypto.randomUUID().slice(0, 12)}`;
    const sample: BackendBatterySample = {
      id,
      userId: user.id,
      level: Math.min(100, Math.max(0, Math.round(level))),
      charging,
      recordedAt: now,
    };

    if (!store.batteryHistory) store.batteryHistory = {};
    // Prune samples older than 48h for this user to keep store lean
    const cutoff = now - 48 * 60 * 60 * 1000;
    for (const [existingId, item] of Object.entries(store.batteryHistory)) {
      if (item.userId === user.id && item.recordedAt < cutoff) {
        delete store.batteryHistory[existingId];
      }
    }
    store.batteryHistory[id] = sample;
    persistStore();
    res.status(201).json({ sample });
  });

  router.delete('/battery-history', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    if (store.batteryHistory) {
      for (const [id, item] of Object.entries(store.batteryHistory)) {
        if (item.userId === user.id) {
          delete store.batteryHistory[id];
        }
      }
      persistStore();
    }
    res.json({ ok: true });
  });

  // Emergency Contacts
  router.post('/emergency-contacts', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const { name, email, phone, relationship = 'Family', source = 'manual' } =
      req.body as Partial<BackendEmergencyContact>;
    if (!name || !name.trim()) {
      res.status(400).json({ error: 'Contact name is required.' });
      return;
    }
    const now = Date.now();
    const id = `cnt-${crypto.randomUUID().slice(0, 12)}`;
    const contact: BackendEmergencyContact = {
      id,
      userId: user.id,
      name: name.trim().slice(0, 100),
      email: email?.trim().slice(0, 150),
      phone: phone?.trim().slice(0, 32),
      relationship: relationship.trim().slice(0, 60) || 'Family',
      source: source === 'google_contacts' ? 'google_contacts' : 'manual',
      createdAt: now,
      updatedAt: now,
    };
    const store = getStore();
    store.emergencyContacts[id] = contact;
    persistStore();
    res.status(201).json({ contact });
  });

  router.delete('/emergency-contacts/:id', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const contact = store.emergencyContacts[req.params.id];
    if (!contact || contact.userId !== user.id) {
      res.status(404).json({ error: 'Emergency contact not found.' });
      return;
    }
    delete store.emergencyContacts[req.params.id];
    persistStore();
    res.json({ ok: true });
  });

  // Emergency SOS Alerts
  router.post('/sos-alerts', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const { id: requestedId, groupId, latitude, longitude, accuracy, message, emailDispatched } =
      req.body as {
        id?: string;
        groupId?: string;
        latitude?: number;
        longitude?: number;
        accuracy?: number;
        message?: string;
        emailDispatched?: boolean;
      };

    const grp = groupId ? store.familyGroups[groupId] : null;
    const viewerUids = grp && grp.memberUids.includes(user.id) ? [...grp.memberUids] : [user.id];
    const now = Date.now();
    const id =
      user.auth_provider === 'google' &&
      typeof requestedId === 'string' &&
      /^[a-zA-Z0-9_\-]{4,64}$/.test(requestedId.trim())
        ? requestedId.trim()
        : `sos-${crypto.randomUUID().slice(0, 12)}`;

    const alert: BackendSosAlert = {
      id,
      userId: user.id,
      userName: user.full_name,
      groupId: grp?.id || '',
      viewerUids,
      latitude,
      longitude,
      accuracy,
      message: (message || 'Emergency SOS triggered — please check on me immediately.').slice(0, 400),
      status: 'active',
      acknowledgedBy: [],
      emailDispatched: Boolean(emailDispatched),
      activatedAt: now,
      updatedAt: now,
    };

    store.sosAlerts[id] = alert;
    if (grp?.members[user.id]) {
      grp.members[user.id].safetyStatus = 'sos';
      grp.members[user.id].updatedAt = now;
    }

    const notifId = `ntf-${crypto.randomUUID().slice(0, 12)}`;
    store.notifications[notifId] = {
      id: notifId,
      userId: user.id,
      viewerUids,
      title: `SOS Alert from ${user.full_name}`,
      message: alert.message,
      type: 'sos',
      isRead: false,
      createdAt: now,
    };

    persistStore();
    res.status(201).json({ alert });
  });

  router.patch('/sos-alerts/:id', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const alert = store.sosAlerts[req.params.id];
    const isMirror = req.query.mirror === '1' && user.auth_provider === 'google';
    if (!alert || (alert.userId !== user.id && !alert.viewerUids.includes(user.id))) {
      if (isMirror) {
        res.json({ ok: true, skipped: true });
        return;
      }
      res.status(404).json({ error: 'SOS alert not found.' });
      return;
    }

    const { action } = req.body as { action?: 'acknowledge' | 'resolve' | 'cancel' };
    const now = Date.now();
    if (action === 'acknowledge') {
      if (!alert.acknowledgedBy.includes(user.id)) {
        alert.acknowledgedBy.push(user.id);
      }
      alert.status = 'acknowledged';
      alert.updatedAt = now;
    } else if ((action === 'resolve' || action === 'cancel') && alert.userId === user.id) {
      alert.status = action === 'resolve' ? 'resolved' : 'cancelled';
      alert.resolvedAt = now;
      alert.updatedAt = now;
      const grp = alert.groupId ? store.familyGroups[alert.groupId] : null;
      if (grp?.members[user.id]) {
        grp.members[user.id].safetyStatus = 'safe';
        grp.members[user.id].updatedAt = now;
      }
    } else {
      res.status(403).json({ error: 'Not authorized to perform that SOS update.' });
      return;
    }

    persistStore();
    res.json({ alert });
  });

  // Notifications
  router.post('/notifications', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const { title, message, type = 'system', viewerUids } = req.body as Partial<BackendNotification>;
    if (!title || !message) {
      res.status(400).json({ error: 'Notification title and message are required.' });
      return;
    }
    const now = Date.now();
    const id = `ntf-${crypto.randomUUID().slice(0, 12)}`;
    const notif: BackendNotification = {
      id,
      userId: user.id,
      viewerUids: Array.isArray(viewerUids)
        ? Array.from(new Set([user.id, ...viewerUids])).slice(0, 25)
        : [user.id],
      title: title.slice(0, 120),
      message: message.slice(0, 400),
      type,
      isRead: false,
      createdAt: now,
    };
    store.notifications[id] = notif;
    persistStore();
    res.status(201).json({ notification: notif });
  });

  router.patch('/notifications/:id/read', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const notif = store.notifications[req.params.id];
    if (!notif || (notif.userId !== user.id && !notif.viewerUids.includes(user.id))) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    notif.isRead = true;
    persistStore();
    res.json({ notification: notif });
  });

  // AI Conversation messages
  router.post('/ai-messages', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const { role, content, language = 'en', modelUsed = 'gemini-4-hydrogen' } =
      req.body as Partial<BackendAiMessage>;
    if (!content || (role !== 'user' && role !== 'assistant')) {
      res.status(400).json({ error: 'Valid AI message role and content are required.' });
      return;
    }
    const id = `ai-${crypto.randomUUID().slice(0, 12)}`;
    const msg: BackendAiMessage = {
      id,
      userId: user.id,
      role,
      content: content.slice(0, 6000),
      language: language === 'ta' ? 'ta' : 'en',
      modelUsed: modelUsed.slice(0, 80),
      createdAt: Date.now(),
    };
    store.aiConversations[id] = msg;
    persistStore();
    res.status(201).json({ message: msg });
  });

  // Abuse reports (submitted by normal users for Admin Family Management review)
  router.post('/abuse-reports', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const { reportedUserId, reportedEmail, groupId, groupName, reason } = req.body as {
      reportedUserId?: string;
      reportedEmail?: string;
      groupId?: string;
      groupName?: string;
      reason?: string;
    };
    if (!reason || !reason.trim()) {
      res.status(400).json({ error: 'Please describe the abuse or safety concern.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const id = `abr-${crypto.randomUUID().slice(0, 12)}`;
    const report: AbuseReportRecord = {
      id,
      reportedUserId: reportedUserId?.slice(0, 128),
      reportedEmail: reportedEmail?.slice(0, 150),
      groupId: groupId?.slice(0, 128),
      groupName: groupName?.slice(0, 80),
      reason: reason.trim().slice(0, 400),
      submittedByUserId: user.id,
      status: 'open',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.abuseReports[id] = report;
    persistStore();
    res.status(201).json({ report });
  });

  // Aggregate telemetry sync from Firebase-backed normal user sessions (strictly zero PII / zero GPS)
  router.post('/telemetry-sync', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const {
      activeGroupCount = 0,
      activeSharingCount = 0,
      activeJourneyCount = 0,
      activeSosCount = 0,
      notificationCount = 0,
    } = req.body as Record<string, unknown>;

    const clamp = (v: unknown) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1000, Math.round(v))) : 0;

    store.telemetryByUser[user.id] = {
      userId: user.id,
      activeGroupCount: clamp(activeGroupCount),
      activeSharingCount: clamp(activeSharingCount),
      activeJourneyCount: clamp(activeJourneyCount),
      activeSosCount: clamp(activeSosCount),
      notificationCount: clamp(notificationCount),
      updatedAt: Date.now(),
    };
    persistStore();
    res.json({ ok: true });
  });

  // Community Safety Reports & Feed
  router.get('/safety-reports', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const userGroupIds = new Set(
      Object.values(store.familyGroups)
        .filter((g) => g.memberUids.includes(user.id))
        .map((g) => g.id)
    );

    const reports = Object.values(store.communitySafetyReports)
      .filter((r) => {
        if (r.status === 'dismissed' && r.userId !== user.id) return false;
        if (r.scope === 'community') return true;
        if (r.userId === user.id) return true;
        return Boolean(r.groupId && userGroupIds.has(r.groupId));
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 100);

    res.json({ reports });
  });

  router.post('/safety-reports', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const {
      title,
      description,
      category = 'suspicious_activity',
      severity = 'moderate',
      locationLabel = '',
      scope = 'community',
      groupId,
    } = req.body as {
      title?: string;
      description?: string;
      category?: CommunitySafetyReportRecord['category'];
      severity?: CommunitySafetyReportRecord['severity'];
      locationLabel?: string;
      scope?: 'community' | 'family';
      groupId?: string;
    };

    if (!title || typeof title !== 'string' || title.trim().length < 3) {
      res.status(400).json({ error: 'Please provide a concise report title (at least 3 characters).' });
      return;
    }
    if (!description || typeof description !== 'string' || description.trim().length < 8) {
      res.status(400).json({ error: 'Please describe the safety issue or observation (at least 8 characters).' });
      return;
    }

    const validCategories: CommunitySafetyReportRecord['category'][] = [
      'suspicious_activity',
      'road_hazard',
      'harassment',
      'scam_alert',
      'safe_spot',
    ];
    const safeCategory = validCategories.includes(category) ? category : 'suspicious_activity';
    const safeSeverity =
      severity === 'low' || severity === 'urgent' ? severity : 'moderate';
    const safeScope = scope === 'family' ? 'family' : 'community';
    let verifiedGroupId: string | undefined;
    if (safeScope === 'family') {
      const targetGrp = groupId ? store.familyGroups[groupId] : undefined;
      if (targetGrp) {
        if (!targetGrp.memberUids.includes(user.id)) {
          res.status(403).json({
            error: 'You must belong to that Family Circle to post a family-scoped report.',
          });
          return;
        }
        verifiedGroupId = targetGrp.id;
      } else if (user.auth_provider === 'google' && typeof groupId === 'string' && groupId.trim()) {
        // Google Sign-In users manage familyGroups in Firestore rather than the local JSON store
        verifiedGroupId = groupId.trim().slice(0, 128);
      } else {
        res.status(403).json({
          error: 'You must belong to that Family Circle to post a family-scoped report.',
        });
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const id = `rep-${crypto.randomUUID().slice(0, 12)}`;
    const report: CommunitySafetyReportRecord = {
      id,
      userId: user.id,
      authorName: user.full_name,
      groupId: verifiedGroupId,
      scope: safeScope,
      category: safeCategory,
      severity: safeSeverity,
      title: title.trim().slice(0, 120),
      description: description.trim().slice(0, 600),
      locationLabel: typeof locationLabel === 'string' ? locationLabel.trim().slice(0, 140) : '',
      status: 'active',
      confirmedBy: [user.id],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    store.communitySafetyReports[id] = report;
    persistStore();
    res.status(201).json({ report });
  });

  router.post('/safety-reports/:id/confirm', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const report = store.communitySafetyReports[req.params.id];
    if (!report) {
      res.status(404).json({ error: 'Safety report not found.' });
      return;
    }
    const inLocalGroup = Boolean(
      report.groupId && store.familyGroups[report.groupId]?.memberUids.includes(user.id)
    );
    if (report.scope === 'family' && report.userId !== user.id && !inLocalGroup) {
      res.status(403).json({ error: 'Not authorized to confirm this family-scoped report.' });
      return;
    }

    const idx = report.confirmedBy.indexOf(user.id);
    if (idx === -1) {
      report.confirmedBy.push(user.id);
    } else if (report.userId !== user.id) {
      report.confirmedBy.splice(idx, 1);
    }
    report.updatedAt = new Date().toISOString();
    persistStore();
    res.json({ report });
  });

  router.patch('/safety-reports/:id/resolve', (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const store = getStore();
    const report = store.communitySafetyReports[req.params.id];
    if (!report) {
      res.status(404).json({ error: 'Safety report not found.' });
      return;
    }
    if (report.userId !== user.id) {
      res.status(403).json({ error: 'Only the report author can resolve this safety report.' });
      return;
    }
    report.status = report.status === 'resolved' ? 'active' : 'resolved';
    report.updatedAt = new Date().toISOString();
    persistStore();
    res.json({ report });
  });

  return router;
}
