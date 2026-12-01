import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { AUTHORIZED_ADMIN_EMAIL, hashPassword, normalizeEmail, normalizePhone } from './security.ts';
import type { AuditLogRecord, BackendUserRecord, SafeCircleStoreData, SystemErrorRecord } from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), '.safecircle-data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

const EMPTY_STORE: SafeCircleStoreData = {
  users: {},
  familyGroups: {},
  journeys: {},
  safeZones: {},
  safeZoneHistory: {},
  batteryHistory: {},
  emergencyContacts: {},
  sosAlerts: {},
  notifications: {},
  aiConversations: {},
  abuseReports: {},
  communitySafetyReports: {},
  auditLogs: [],
  systemErrors: [],
  passwordResets: {},
  refreshTokens: {},
  revokedAccessJtis: {},
  telemetryByUser: {},
};

let storeState: SafeCircleStoreData = loadStoreFromDisk();

function ensureAdminProvisioned(data: SafeCircleStoreData): void {
  const existingAdmin = Object.values(data.users).find(
    (u) => normalizeEmail(u.email) === AUTHORIZED_ADMIN_EMAIL
  );
  const envAdminPass = (process.env.ADMIN_PASSWORD || '').trim();
  const nowIso = new Date().toISOString();

  if (!existingAdmin) {
    const adminId = 'admin-gvijayraj2005';
    data.users[adminId] = {
      id: adminId,
      full_name: 'Vijayraj G (Administrator)',
      email: AUTHORIZED_ADMIN_EMAIL,
      phone_number: '',
      // If ADMIN_PASSWORD env var is set, hash it; otherwise empty until one-time first-run claim
      password_hash: envAdminPass ? hashPassword(envAdminPass) : '',
      role: 'ADMIN',
      is_active: true,
      is_verified: true,
      preferred_language: 'en',
      accepted_terms: true,
      notify_safe_zones: false,
      notify_journeys: false,
      notify_sos: false,
      notify_low_battery: false,
      hide_address_on_lock_screen: true,
      auth_provider: 'password',
      created_at: nowIso,
      updated_at: nowIso,
    };
  } else {
    // Backend strictly enforces ADMIN role only for the authorized administrator
    existingAdmin.role = 'ADMIN';
    existingAdmin.is_verified = true;
    existingAdmin.is_active = true;
    if (envAdminPass) {
      existingAdmin.password_hash = hashPassword(envAdminPass);
      existingAdmin.updated_at = nowIso;
    }
  }
}

function loadStoreFromDisk(): SafeCircleStoreData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<SafeCircleStoreData>;
      const merged: SafeCircleStoreData = {
        ...structuredClone(EMPTY_STORE),
        ...parsed,
        users: parsed.users || {},
        familyGroups: parsed.familyGroups || {},
        journeys: parsed.journeys || {},
        safeZones: parsed.safeZones || {},
        safeZoneHistory: parsed.safeZoneHistory || {},
        batteryHistory: parsed.batteryHistory || {},
        emergencyContacts: parsed.emergencyContacts || {},
        sosAlerts: parsed.sosAlerts || {},
        notifications: parsed.notifications || {},
        aiConversations: parsed.aiConversations || {},
        abuseReports: parsed.abuseReports || {},
        communitySafetyReports: parsed.communitySafetyReports || {},
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        systemErrors: Array.isArray(parsed.systemErrors) ? parsed.systemErrors : [],
        passwordResets: parsed.passwordResets || {},
        refreshTokens: parsed.refreshTokens || {},
        revokedAccessJtis: parsed.revokedAccessJtis || {},
        telemetryByUser: parsed.telemetryByUser || {},
      };
      ensureAdminProvisioned(merged);
      return merged;
    }
  } catch (err) {
    console.error('Failed to read SafeCircle store, initializing fresh store:', err);
  }
  const fresh = structuredClone(EMPTY_STORE);
  ensureAdminProvisioned(fresh);
  persistStore(fresh);
  return fresh;
}

export function persistStore(target: SafeCircleStoreData = storeState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(target, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.error('Failed to persist SafeCircle store:', err);
  }
}

export function getStore(): SafeCircleStoreData {
  return storeState;
}

export function findUserByEmail(email: string): BackendUserRecord | undefined {
  const norm = normalizeEmail(email);
  return Object.values(storeState.users).find((u) => normalizeEmail(u.email) === norm);
}

export function findUserByIdentifier(identifier: string): BackendUserRecord | undefined {
  const trimmed = identifier.trim();
  if (!trimmed) return undefined;
  const normMail = normalizeEmail(trimmed);
  const normPhone = normalizePhone(trimmed);
  return Object.values(storeState.users).find(
    (u) =>
      normalizeEmail(u.email) === normMail ||
      (normPhone.length >= 6 && u.phone_number && normalizePhone(u.phone_number) === normPhone)
  );
}

export function isAdminPasswordConfigured(): boolean {
  if ((process.env.ADMIN_PASSWORD || '').trim().length > 0) {
    return true;
  }
  const admin = findUserByEmail(AUTHORIZED_ADMIN_EMAIL);
  return Boolean(admin && admin.password_hash);
}

export function recordAuditLog(params: {
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  ipAddress: string;
}): void {
  const entry: AuditLogRecord = {
    id: `aud-${crypto.randomUUID().slice(0, 12)}`,
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    summary: params.summary.slice(0, 300),
    ipAddress: params.ipAddress,
    createdAt: new Date().toISOString(),
  };
  storeState.auditLogs.unshift(entry);
  if (storeState.auditLogs.length > 250) {
    storeState.auditLogs = storeState.auditLogs.slice(0, 250);
  }
  persistStore();
}

export function recordSystemError(params: {
  route: string;
  statusCode: number;
  message: string;
}): void {
  const entry: SystemErrorRecord = {
    id: `err-${crypto.randomUUID().slice(0, 12)}`,
    route: params.route.slice(0, 120),
    statusCode: params.statusCode,
    message: params.message.slice(0, 240),
    createdAt: new Date().toISOString(),
  };
  storeState.systemErrors.unshift(entry);
  if (storeState.systemErrors.length > 100) {
    storeState.systemErrors = storeState.systemErrors.slice(0, 100);
  }
  persistStore();
}

export function pruneRevokedTokens(): void {
  const nowSec = Math.floor(Date.now() / 1000);
  for (const [jti, exp] of Object.entries(storeState.revokedAccessJtis)) {
    if (exp <= nowSec) {
      delete storeState.revokedAccessJtis[jti];
    }
  }
  const nowMs = Date.now();
  for (const [tid, rec] of Object.entries(storeState.refreshTokens)) {
    if (rec.expiresAt <= nowMs || rec.revoked) {
      delete storeState.refreshTokens[tid];
    }
  }
}
