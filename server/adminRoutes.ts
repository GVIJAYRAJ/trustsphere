import { Router, type Response } from 'express';
import { getClientIp, sanitizePublicUser } from './security.ts';
import { getStore, persistStore, recordAuditLog } from './store.ts';
import { requireAdmin, requireAuth, type AuthenticatedRequest } from './middleware.ts';

export function createAdminRouter(): Router {
  const router = Router();

  // Every route in /api/admin/* independently enforces JWT auth + ADMIN role (returns 403 for USER)
  router.use(requireAuth, requireAdmin);

  // GET /api/admin/dashboard/ — privacy-preserving aggregate counts & recent user registrations
  router.get('/dashboard', (_req: AuthenticatedRequest, res: Response) => {
    const store = getStore();
    const allUsers = Object.values(store.users).filter((u) => u.role === 'USER');
    const verifiedUsers = allUsers.filter((u) => u.is_verified);

    const groups = Object.values(store.familyGroups);
    const localSharingSessions = groups.reduce((acc, grp) => {
      return acc + Object.values(grp.members).filter((m) => m.sharingEnabled).length;
    }, 0);

    const localActiveJourneys = Object.values(store.journeys).filter(
      (j) => j.status === 'active' || j.status === 'overdue'
    ).length;

    const localActiveSos = Object.values(store.sosAlerts).filter(
      (s) => s.status === 'active' || s.status === 'acknowledged'
    ).length;

    const localNotifications = Object.keys(store.notifications).length;

    // Include sanitized aggregate telemetry from Firebase-backed sessions
    const telemetry = Object.values(store.telemetryByUser);
    const syncedGroupCount = telemetry.reduce((s, t) => s + t.activeGroupCount, 0);
    const syncedSharingCount = telemetry.reduce((s, t) => s + t.activeSharingCount, 0);
    const syncedJourneyCount = telemetry.reduce((s, t) => s + t.activeJourneyCount, 0);
    const syncedSosCount = telemetry.reduce((s, t) => s + t.activeSosCount, 0);
    const syncedNotifications = telemetry.reduce((s, t) => s + t.notificationCount, 0);

    // Build real 7-day user registration & safety report trend series (no simulated figures)
    const today = new Date();
    const dayKeys: string[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      dayKeys.push(d.toISOString().slice(0, 10));
    }
    const communityReportsList = Object.values(store.communitySafetyReports);
    const registrationSeries = dayKeys.map((day) => {
      const usersCount = allUsers.filter((u) => u.created_at.slice(0, 10) === day).length;
      const reportsCount = communityReportsList.filter(
        (r) => r.createdAt.slice(0, 10) === day
      ).length;
      const label = new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      });
      return {
        date: day,
        label,
        users: usersCount,
        reports: reportsCount,
      };
    });

    const recentRegistrations = [...allUsers]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 8)
      .map((u) => ({
        id: u.id,
        full_name: u.full_name,
        email: u.email,
        is_verified: u.is_verified,
        is_active: u.is_active,
        auth_provider: u.auth_provider,
        created_at: u.created_at,
      }));

    res.json({
      stats: {
        totalRegisteredUsers: allUsers.length,
        verifiedUsers: verifiedUsers.length,
        totalFamilyGroups: groups.length + syncedGroupCount,
        activeSharingSessions: localSharingSessions + syncedSharingCount,
        activeJourneys: localActiveJourneys + syncedJourneyCount,
        activeSosAlerts: localActiveSos + syncedSosCount,
        totalNotifications: localNotifications + syncedNotifications,
        openAbuseReports: Object.values(store.abuseReports).filter((r) => r.status === 'open').length,
        openSafetyReports: communityReportsList.filter(
          (r) => r.status === 'active' || r.status === 'reviewing'
        ).length,
      },
      registrationSeries,
      recentRegistrations,
    });
  });

  // GET /api/admin/users/
  router.get('/users', (req: AuthenticatedRequest, res: Response) => {
    const store = getStore();
    const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';

    let list = Object.values(store.users);
    if (search) {
      list = list.filter(
        (u) =>
          u.full_name.toLowerCase().includes(search) ||
          u.email.toLowerCase().includes(search) ||
          u.phone_number.toLowerCase().includes(search)
      );
    }
    if (statusFilter === 'active') {
      list = list.filter((u) => u.is_active);
    } else if (statusFilter === 'inactive') {
      list = list.filter((u) => !u.is_active);
    } else if (statusFilter === 'verified') {
      list = list.filter((u) => u.is_verified);
    }

    list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    // Admin privacy restriction: return only account management fields (never GPS, chats, or routes)
    res.json({
      users: list.map(sanitizePublicUser),
      total: list.length,
    });
  });

  // GET /api/admin/users/:id/
  router.get('/users/:id', (req: AuthenticatedRequest, res: Response) => {
    const store = getStore();
    const target = store.users[req.params.id];
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const groupCount = Object.values(store.familyGroups).filter((g) =>
      g.memberUids.includes(target.id)
    ).length;

    res.json({
      user: sanitizePublicUser(target),
      summary: {
        familyGroupCount: groupCount,
        sosAlertCount: Object.values(store.sosAlerts).filter((s) => s.userId === target.id).length,
        abuseReportsCount: Object.values(store.abuseReports).filter(
          (r) => r.reportedUserId === target.id
        ).length,
      },
    });
  });

  // PATCH /api/admin/users/:id/status/ — activate/deactivate account or manage verification
  router.patch('/users/:id/status', (req: AuthenticatedRequest, res: Response) => {
    const store = getStore();
    const admin = req.authUser!;
    const target = store.users[req.params.id];
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (target.id === admin.id || target.role === 'ADMIN') {
      res.status(400).json({ error: 'Administrator accounts cannot be deactivated here.' });
      return;
    }

    const { is_active, is_verified } = req.body as {
      is_active?: boolean;
      is_verified?: boolean;
    };

    if (typeof is_active !== 'boolean' && typeof is_verified !== 'boolean') {
      res.status(400).json({ error: 'Provide is_active or is_verified boolean.' });
      return;
    }

    const changes: string[] = [];
    if (typeof is_active === 'boolean' && is_active !== target.is_active) {
      target.is_active = is_active;
      changes.push(`is_active=${is_active}`);
      if (!is_active) {
        // Immediately revoke active refresh tokens when deactivated
        for (const rt of Object.values(store.refreshTokens)) {
          if (rt.userId === target.id) {
            rt.revoked = true;
          }
        }
      }
    }
    if (typeof is_verified === 'boolean' && is_verified !== target.is_verified) {
      target.is_verified = is_verified;
      changes.push(`is_verified=${is_verified}`);
    }

    target.updated_at = new Date().toISOString();
    persistStore();

    recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'ADMIN_UPDATE_USER_STATUS',
      targetType: 'user',
      targetId: target.id,
      summary: `Updated ${target.email}: ${changes.join(', ') || 'no changes'}`,
      ipAddress: getClientIp(req),
    });

    res.json({ user: sanitizePublicUser(target) });
  });

  // GET /api/admin/family-groups/ — privacy-scoped group overview & abuse reports (no live GPS!)
  router.get('/family-groups', (_req: AuthenticatedRequest, res: Response) => {
    const store = getStore();
    const groups = Object.values(store.familyGroups).map((grp) => ({
      id: grp.id,
      groupName: grp.groupName,
      memberCount: grp.memberUids.length,
      createdAt: new Date(grp.createdAt).toISOString(),
      updatedAt: new Date(grp.updatedAt).toISOString(),
      members: Object.values(grp.members).map((m) => ({
        uid: m.uid,
        displayName: m.displayName,
        role: m.role,
        sharingEnabled: m.sharingEnabled,
        // Intentionally omit latitude, longitude, accuracy, and exact location data
      })),
    }));

    const abuseReports = Object.values(store.abuseReports).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    res.json({
      groups,
      abuseReports,
    });
  });

  // PATCH /api/admin/abuse-reports/:id/ — review/resolve reported account abuse
  router.patch('/abuse-reports/:id', (req: AuthenticatedRequest, res: Response) => {
    const store = getStore();
    const admin = req.authUser!;
    const report = store.abuseReports[req.params.id];
    if (!report) {
      res.status(404).json({ error: 'Abuse report not found.' });
      return;
    }

    const { status, resolutionNote, deactivateReportedUser } = req.body as {
      status?: 'open' | 'reviewing' | 'resolved' | 'dismissed';
      resolutionNote?: string;
      deactivateReportedUser?: boolean;
    };

    if (!status || !['open', 'reviewing', 'resolved', 'dismissed'].includes(status)) {
      res.status(400).json({ error: 'Invalid abuse report status.' });
      return;
    }

    report.status = status;
    if (typeof resolutionNote === 'string') {
      report.resolutionNote = resolutionNote.trim().slice(0, 300);
    }
    report.updatedAt = new Date().toISOString();

    if (deactivateReportedUser && report.reportedUserId && store.users[report.reportedUserId]) {
      const target = store.users[report.reportedUserId];
      if (target.role !== 'ADMIN') {
        target.is_active = false;
        target.updated_at = new Date().toISOString();
        for (const rt of Object.values(store.refreshTokens)) {
          if (rt.userId === target.id) rt.revoked = true;
        }
      }
    }

    persistStore();
    recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'ADMIN_MANAGE_ABUSE_REPORT',
      targetType: 'abuse_report',
      targetId: report.id,
      summary: `Set abuse report ${report.id} status=${status}${deactivateReportedUser ? ' and deactivated reported user' : ''}`,
      ipAddress: getClientIp(req),
    });

    res.json({ report });
  });

  // GET /api/admin/sos-alerts/ — metadata & lifecycle status only (NO private GPS coordinates!)
  router.get('/sos-alerts', (_req: AuthenticatedRequest, res: Response) => {
    const store = getStore();
    const alerts = Object.values(store.sosAlerts)
      .sort((a, b) => b.activatedAt - a.activatedAt)
      .map((a) => ({
        id: a.id,
        userId: a.userId,
        userName: a.userName,
        groupId: a.groupId,
        groupName: store.familyGroups[a.groupId]?.groupName || 'Family Circle',
        status: a.status,
        acknowledgementCount: a.acknowledgedBy.length,
        emailDispatched: a.emailDispatched,
        activatedAt: new Date(a.activatedAt).toISOString(),
        resolvedAt: a.resolvedAt ? new Date(a.resolvedAt).toISOString() : null,
        updatedAt: new Date(a.updatedAt).toISOString(),
        // Intentionally omit latitude, longitude, and personal SOS message content for admin privacy
      }));

    res.json({ alerts });
  });

  // GET /api/admin/system-health/ — API health, notification delivery status, errors, & audit logs
  router.get('/system-health', (_req: AuthenticatedRequest, res: Response) => {
    const store = getStore();
    const allNotifications = Object.values(store.notifications);
    const byType: Record<string, number> = {};
    let readCount = 0;
    for (const n of allNotifications) {
      byType[n.type] = (byType[n.type] || 0) + 1;
      if (n.isRead) readCount++;
    }

    const geminiConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    const mapsConfigured = Boolean(
      (process.env.VITE_GOOGLE_MAPS_API_KEY &&
        process.env.VITE_GOOGLE_MAPS_API_KEY !== 'MY_GOOGLE_MAPS_API_KEY') ||
        (process.env.GOOGLE_MAPS_API_KEY &&
          process.env.GOOGLE_MAPS_API_KEY !== 'MY_GOOGLE_MAPS_API_KEY')
    );

    res.json({
      health: {
        status: 'healthy',
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
        databaseStatus: 'connected',
        geminiConfigured,
        mapsConfigured,
        activeSessions: Object.values(store.refreshTokens).filter(
          (r) => !r.revoked && r.expiresAt > Date.now()
        ).length,
      },
      notificationsSummary: {
        totalDelivered: allNotifications.length,
        readCount,
        unreadCount: allNotifications.length - readCount,
        byType,
      },
      recentErrors: store.systemErrors.slice(0, 25),
      auditLogs: store.auditLogs.slice(0, 50),
    });
  });

  // GET /api/admin/safety-reports/ — community safety issues overview for moderation
  router.get('/safety-reports', (_req: AuthenticatedRequest, res: Response) => {
    const store = getStore();
    const reports = Object.values(store.communitySafetyReports).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    res.json({ reports });
  });

  // PATCH /api/admin/safety-reports/:id/ — moderate community safety reports
  router.patch('/safety-reports/:id', (req: AuthenticatedRequest, res: Response) => {
    const store = getStore();
    const admin = req.authUser!;
    const report = store.communitySafetyReports[req.params.id];
    if (!report) {
      res.status(404).json({ error: 'Safety report not found.' });
      return;
    }
    const { status, adminNote } = req.body as {
      status?: 'active' | 'reviewing' | 'resolved' | 'dismissed';
      adminNote?: string;
    };
    if (!status || !['active', 'reviewing', 'resolved', 'dismissed'].includes(status)) {
      res.status(400).json({ error: 'Invalid safety report status.' });
      return;
    }
    report.status = status;
    if (typeof adminNote === 'string') {
      report.adminNote = adminNote.trim().slice(0, 300);
    }
    report.updatedAt = new Date().toISOString();
    persistStore();
    recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'ADMIN_MODERATE_SAFETY_REPORT',
      targetType: 'community_safety_report',
      targetId: report.id,
      summary: `Set community safety report ${report.id} status=${status}`,
      ipAddress: getClientIp(req),
    });
    res.json({ report });
  });

  return router;
}
