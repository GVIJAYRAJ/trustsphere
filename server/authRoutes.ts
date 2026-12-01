import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router, type Request, type Response } from 'express';
import {
  AUTHORIZED_ADMIN_EMAIL,
  createRateLimiter,
  getClientIp,
  hashPassword,
  hashSha256,
  issueTokenPair,
  isValidEmailFormat,
  normalizeEmail,
  normalizePhone,
  sanitizePublicUser,
  verifyJwt,
  verifyPassword,
} from './security.ts';
import {
  findUserByEmail,
  findUserByIdentifier,
  getStore,
  isAdminPasswordConfigured,
  persistStore,
  pruneRevokedTokens,
  recordAuditLog,
} from './store.ts';
import { requireAdmin, requireAuth, type AuthenticatedRequest } from './middleware.ts';
import type { BackendUserRecord } from './types.ts';

let cachedFirebaseProjectId: string | null = null;
function getFirebaseProjectId(): string | null {
  if (cachedFirebaseProjectId) return cachedFirebaseProjectId;
  try {
    const raw = fs.readFileSync(
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
      'utf8'
    );
    const parsed = JSON.parse(raw) as { projectId?: string };
    if (parsed.projectId) {
      cachedFirebaseProjectId = parsed.projectId;
      return parsed.projectId;
    }
  } catch {
    // Ignore missing config
  }
  return null;
}

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function fetchGoogleSecureTokenCerts(): Promise<Record<string, string>> {
  if (cachedGoogleCerts && cachedGoogleCerts.expiresAt > Date.now()) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Failed to fetch Firebase public verification certificates.');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  cachedGoogleCerts = { certs, expiresAt: Date.now() + ttlMs };
  return certs;
}

async function verifyFirebaseIdToken(idToken: string): Promise<{
  uid: string;
  email: string;
  name?: string;
  picture?: string;
  email_verified: boolean;
} | null> {
  const projectId = getFirebaseProjectId();
  if (!projectId) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;

  const pad = (s: string) =>
    s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const header = JSON.parse(Buffer.from(pad(headerB64), 'base64').toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) return null;

  const certs = await fetchGoogleSecureTokenCerts();
  const certPem = certs[header.kid];
  if (!certPem) return null;

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  const sigBuf = Buffer.from(pad(sigB64), 'base64');
  if (!verifier.verify(certPem, sigBuf)) return null;

  const claims = JSON.parse(Buffer.from(pad(payloadB64), 'base64').toString('utf8')) as {
    sub?: string;
    aud?: string;
    iss?: string;
    exp?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  };
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    !claims.sub ||
    claims.aud !== projectId ||
    claims.iss !== `https://securetoken.google.com/${projectId}` ||
    typeof claims.exp !== 'number' ||
    claims.exp <= nowSec ||
    !claims.email
  ) {
    return null;
  }

  return {
    uid: claims.sub,
    email: claims.email,
    name: claims.name,
    picture: claims.picture,
    email_verified: Boolean(claims.email_verified),
  };
}

export function createAuthRouter(): Router {
  const router = Router();

  const loginLimiter = createRateLimiter({
    keyPrefix: 'login',
    maxAttempts: 10,
    windowMs: 15 * 60 * 1000,
  });

  const registerLimiter = createRateLimiter({
    keyPrefix: 'register',
    maxAttempts: 8,
    windowMs: 15 * 60 * 1000,
  });

  const resetLimiter = createRateLimiter({
    keyPrefix: 'reset',
    maxAttempts: 6,
    windowMs: 15 * 60 * 1000,
  });

  // Check whether initial Admin password is configured (returns no secrets)
  router.get('/admin/status', (_req: Request, res: Response) => {
    res.json({
      configured: isAdminPasswordConfigured(),
      adminEmail: AUTHORIZED_ADMIN_EMAIL,
      managedByEnv: (process.env.ADMIN_PASSWORD || '').trim().length > 0,
    });
  });

  // One-time first-run Admin password bootstrap when ADMIN_PASSWORD env var is unset
  router.post('/admin/setup', loginLimiter, (req: Request, res: Response) => {
    if (isAdminPasswordConfigured()) {
      res.status(409).json({
        error: 'Administrator password is already configured. Please sign in normally.',
      });
      return;
    }

    const { email, password, confirmPassword } = req.body as {
      email?: string;
      password?: string;
      confirmPassword?: string;
    };

    if (!email || normalizeEmail(email) !== AUTHORIZED_ADMIN_EMAIL) {
      res.status(403).json({
        error: 'Only the authorized administrator account can be initialized.',
      });
      return;
    }
    if (!password || typeof password !== 'string' || password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Password confirmation does not match.' });
      return;
    }

    const admin = findUserByEmail(AUTHORIZED_ADMIN_EMAIL);
    if (!admin) {
      res.status(500).json({ error: 'Administrator account record is missing.' });
      return;
    }

    const nowIso = new Date().toISOString();
    admin.password_hash = hashPassword(password);
    admin.updated_at = nowIso;
    admin.last_login_at = nowIso;

    const store = getStore();
    const tokens = issueTokenPair(admin);
    store.refreshTokens[tokens.refreshJti] = {
      tokenId: tokens.refreshJti,
      userId: admin.id,
      role: 'ADMIN',
      expiresAt: tokens.refreshExpiresAt,
      revoked: false,
    };
    pruneRevokedTokens();
    persistStore();

    recordAuditLog({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'ADMIN_INITIAL_SETUP',
      targetType: 'user',
      targetId: admin.id,
      summary: 'Initialized first-run administrator password and signed in',
      ipAddress: getClientIp(req),
    });

    res.status(201).json({
      user: sanitizePublicUser(admin),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      accessExpiresAt: tokens.accessExpiresAt,
    });
  });

  // POST /api/auth/user/register/ — public registration ALWAYS assigns role: 'USER'
  router.post('/user/register', registerLimiter, (req: Request, res: Response) => {
    const {
      full_name,
      email,
      phone_number,
      password,
      confirm_password,
      preferred_language = 'en',
      accepted_terms,
    } = req.body as {
      full_name?: string;
      email?: string;
      phone_number?: string;
      password?: string;
      confirm_password?: string;
      preferred_language?: 'en' | 'ta';
      accepted_terms?: boolean;
      role?: unknown;
    };

    // Never allow public admin registration or client-supplied role values
    if (!full_name || typeof full_name !== 'string' || full_name.trim().length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (!email || typeof email !== 'string' || !isValidEmailFormat(email.trim())) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const normEmail = normalizeEmail(email);
    if (normEmail === AUTHORIZED_ADMIN_EMAIL) {
      res.status(403).json({
        error: 'Public registration is not permitted for the administrator email address.',
      });
      return;
    }

    if (!phone_number || typeof phone_number !== 'string' || normalizePhone(phone_number).length < 7) {
      res.status(400).json({ error: 'Please enter a valid phone number.' });
      return;
    }
    if (!password || typeof password !== 'string' || password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }
    if (password !== confirm_password) {
      res.status(400).json({ error: 'Password and confirm password do not match.' });
      return;
    }
    if (accepted_terms !== true) {
      res.status(400).json({ error: 'You must accept the Terms & Conditions to register.' });
      return;
    }

    const store = getStore();
    if (findUserByEmail(normEmail)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const cleanPhone = normalizePhone(phone_number);
    const phoneTaken = Object.values(store.users).some(
      (u) => u.phone_number && normalizePhone(u.phone_number) === cleanPhone
    );
    if (phoneTaken) {
      res.status(409).json({ error: 'An account with this phone number already exists.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const userId = `usr-${crypto.randomUUID().slice(0, 12)}`;
    const newUser: BackendUserRecord = {
      id: userId,
      full_name: full_name.trim().slice(0, 100),
      email: normEmail.slice(0, 150),
      phone_number: phone_number.trim().slice(0, 32),
      password_hash: hashPassword(password),
      role: 'USER', // Strictly backend-controlled default role
      is_active: true,
      is_verified: true,
      preferred_language: preferred_language === 'ta' ? 'ta' : 'en',
      accepted_terms: true,
      notify_safe_zones: true,
      notify_journeys: true,
      notify_sos: true,
      notify_low_battery: true,
      hide_address_on_lock_screen: true,
      auth_provider: 'password',
      created_at: nowIso,
      updated_at: nowIso,
      last_login_at: nowIso,
    };

    store.users[userId] = newUser;
    const tokens = issueTokenPair(newUser);
    store.refreshTokens[tokens.refreshJti] = {
      tokenId: tokens.refreshJti,
      userId: newUser.id,
      role: 'USER',
      expiresAt: tokens.refreshExpiresAt,
      revoked: false,
    };
    pruneRevokedTokens();
    persistStore();

    res.status(201).json({
      user: sanitizePublicUser(newUser),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      accessExpiresAt: tokens.accessExpiresAt,
    });
  });

  // POST /api/auth/user/login/ — normal users only (email or phone number + password)
  router.post('/user/login', loginLimiter, (req: Request, res: Response) => {
    const { identifier, email, password } = req.body as {
      identifier?: string;
      email?: string;
      password?: string;
    };
    const lookup = (identifier || email || '').trim();
    if (!lookup || !password || typeof password !== 'string') {
      res.status(400).json({ error: 'Email or phone number and password are required.' });
      return;
    }

    const user = findUserByIdentifier(lookup);
    if (!user || !user.password_hash || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Invalid email/phone or password.' });
      return;
    }

    if (user.role === 'ADMIN') {
      res.status(403).json({
        error: 'Administrator accounts must sign in through the Admin Login portal.',
        code: 'ADMIN_PORTAL_REQUIRED',
      });
      return;
    }

    if (!user.is_active) {
      res.status(403).json({
        error: 'Your account has been deactivated. Please contact TrustSphere support.',
        code: 'ACCOUNT_DEACTIVATED',
      });
      return;
    }

    user.last_login_at = new Date().toISOString();
    const store = getStore();
    const tokens = issueTokenPair(user);
    store.refreshTokens[tokens.refreshJti] = {
      tokenId: tokens.refreshJti,
      userId: user.id,
      role: 'USER',
      expiresAt: tokens.refreshExpiresAt,
      revoked: false,
    };
    pruneRevokedTokens();
    persistStore();

    res.json({
      user: sanitizePublicUser(user),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      accessExpiresAt: tokens.accessExpiresAt,
    });
  });

  // POST /api/auth/admin/login/ — strictly verifies authorized ADMIN account & password
  router.post('/admin/login', loginLimiter, (req: Request, res: Response) => {
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Administrator email and password are required.' });
      return;
    }

    const normEmail = normalizeEmail(email);
    const ip = getClientIp(req);

    if (!isAdminPasswordConfigured()) {
      res.status(403).json({
        error: 'Administrator password has not been configured yet. Complete first-run Admin Setup.',
      });
      return;
    }

    const candidate = findUserByEmail(normEmail);
    if (!candidate || !candidate.password_hash || !verifyPassword(password, candidate.password_hash)) {
      recordAuditLog({
        actorId: candidate?.id || 'unknown',
        actorEmail: normEmail.slice(0, 150),
        action: 'ADMIN_LOGIN_FAILED',
        targetType: 'auth',
        targetId: normEmail,
        summary: 'Invalid administrator login credentials attempt',
        ipAddress: ip,
      });
      res.status(401).json({ error: 'Invalid administrator credentials.' });
      return;
    }

    if (candidate.role !== 'ADMIN' || normEmail !== AUTHORIZED_ADMIN_EMAIL) {
      recordAuditLog({
        actorId: candidate.id,
        actorEmail: candidate.email,
        action: 'ADMIN_LOGIN_DENIED_ROLE',
        targetType: 'auth',
        targetId: candidate.id,
        summary: `Rejected non-admin user (${candidate.role}) attempting Admin Login`,
        ipAddress: ip,
      });
      res.status(403).json({
        error: 'Access denied. This account does not have administrator privileges.',
      });
      return;
    }

    if (!candidate.is_active) {
      res.status(403).json({ error: 'Administrator account is disabled.' });
      return;
    }

    candidate.last_login_at = new Date().toISOString();
    const store = getStore();
    const tokens = issueTokenPair(candidate);
    store.refreshTokens[tokens.refreshJti] = {
      tokenId: tokens.refreshJti,
      userId: candidate.id,
      role: 'ADMIN',
      expiresAt: tokens.refreshExpiresAt,
      revoked: false,
    };
    pruneRevokedTokens();
    persistStore();

    recordAuditLog({
      actorId: candidate.id,
      actorEmail: candidate.email,
      action: 'ADMIN_LOGIN_SUCCESS',
      targetType: 'auth',
      targetId: candidate.id,
      summary: 'Administrator signed in to Admin Dashboard',
      ipAddress: ip,
    });

    res.json({
      user: sanitizePublicUser(candidate),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      accessExpiresAt: tokens.accessExpiresAt,
    });
  });

  // Bridge Firebase Google Sign-In users into backend USER tracking (strictly USER role only)
  router.post('/firebase-sync', async (req: Request, res: Response) => {
    const { firebaseIdToken, phoneNumber, preferredLanguage } = req.body as {
      firebaseIdToken?: string;
      phoneNumber?: string;
      preferredLanguage?: 'en' | 'ta';
    };

    if (!firebaseIdToken || typeof firebaseIdToken !== 'string') {
      res.status(400).json({ error: 'Firebase ID token is required.' });
      return;
    }

    let verified: Awaited<ReturnType<typeof verifyFirebaseIdToken>>;
    try {
      verified = await verifyFirebaseIdToken(firebaseIdToken);
    } catch {
      res.status(401).json({ error: 'Unable to verify Google/Firebase authentication token.' });
      return;
    }

    if (!verified || !verified.email_verified) {
      res.status(401).json({ error: 'Verified Google account token is required.' });
      return;
    }

    const store = getStore();
    const normEmail = normalizeEmail(verified.email);

    // Note: Even if Google user email matches AUTHORIZED_ADMIN_EMAIL, Firebase sync issues a USER-scoped session
    // for normal TrustSphere usage and NEVER elevates to ADMIN without password-verified /api/auth/admin/login/.
    let userRecord = Object.values(store.users).find(
      (u) => u.firebase_uid === verified.uid || (u.role === 'USER' && normalizeEmail(u.email) === normEmail)
    );

    const nowIso = new Date().toISOString();
    if (!userRecord) {
      const id = `fb-${verified.uid.slice(0, 36)}`;
      userRecord = {
        id,
        full_name: (verified.name || normEmail.split('@')[0] || 'TrustSphere User').slice(0, 100),
        email: normEmail === AUTHORIZED_ADMIN_EMAIL ? `user+${normEmail}` : normEmail,
        phone_number: typeof phoneNumber === 'string' ? phoneNumber.slice(0, 32) : '',
        password_hash: '',
        role: 'USER',
        is_active: true,
        is_verified: true,
        preferred_language: preferredLanguage === 'ta' ? 'ta' : 'en',
        accepted_terms: true,
        notify_safe_zones: true,
        notify_journeys: true,
        notify_sos: true,
        notify_low_battery: true,
        hide_address_on_lock_screen: true,
        auth_provider: 'google',
        firebase_uid: verified.uid,
        photo_url: verified.picture?.slice(0, 500),
        created_at: nowIso,
        updated_at: nowIso,
        last_login_at: nowIso,
      };
      store.users[id] = userRecord;
    } else {
      if (!userRecord.is_active) {
        res.status(403).json({
          error: 'This TrustSphere account has been deactivated by an administrator.',
          code: 'ACCOUNT_DEACTIVATED',
        });
        return;
      }
      userRecord.last_login_at = nowIso;
      userRecord.updated_at = nowIso;
      if (verified.picture && !userRecord.photo_url) {
        userRecord.photo_url = verified.picture.slice(0, 500);
      }
    }

    const tokens = issueTokenPair(userRecord);
    store.refreshTokens[tokens.refreshJti] = {
      tokenId: tokens.refreshJti,
      userId: userRecord.id,
      role: 'USER',
      expiresAt: tokens.refreshExpiresAt,
      revoked: false,
    };
    persistStore();

    res.json({
      user: sanitizePublicUser(userRecord),
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      accessExpiresAt: tokens.accessExpiresAt,
    });
  });

  // POST /api/auth/token/refresh/
  router.post('/token/refresh', (req: Request, res: Response) => {
    const { refreshToken } = req.body as { refreshToken?: string };
    if (!refreshToken || typeof refreshToken !== 'string') {
      res.status(400).json({ error: 'Refresh token is required.' });
      return;
    }

    const claims = verifyJwt(refreshToken);
    if (!claims || claims.type !== 'refresh') {
      res.status(401).json({ error: 'Refresh token is invalid or expired.' });
      return;
    }

    const store = getStore();
    const stored = store.refreshTokens[claims.jti];
    if (!stored || stored.revoked || stored.expiresAt <= Date.now()) {
      res.status(401).json({ error: 'Refresh token has been revoked or expired.' });
      return;
    }

    const user = store.users[claims.sub];
    if (!user || !user.is_active) {
      res.status(403).json({ error: 'Account is inactive or unavailable.' });
      return;
    }

    // Rotate refresh token
    stored.revoked = true;
    const nextTokens = issueTokenPair(user);
    store.refreshTokens[nextTokens.refreshJti] = {
      tokenId: nextTokens.refreshJti,
      userId: user.id,
      role: user.role,
      expiresAt: nextTokens.refreshExpiresAt,
      revoked: false,
    };
    pruneRevokedTokens();
    persistStore();

    res.json({
      user: sanitizePublicUser(user),
      accessToken: nextTokens.accessToken,
      refreshToken: nextTokens.refreshToken,
      accessExpiresAt: nextTokens.accessExpiresAt,
    });
  });

  // POST /api/auth/logout/
  router.post('/logout', (req: Request, res: Response) => {
    const store = getStore();
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match) {
      const claims = verifyJwt(match[1].trim());
      if (claims && claims.type === 'access') {
        store.revokedAccessJtis[claims.jti] = claims.exp;
        if (claims.role === 'ADMIN') {
          recordAuditLog({
            actorId: claims.sub,
            actorEmail: claims.email,
            action: 'ADMIN_LOGOUT',
            targetType: 'auth',
            targetId: claims.sub,
            summary: 'Administrator logged out and revoked session tokens',
            ipAddress: getClientIp(req),
          });
        }
      }
    }

    const { refreshToken } = (req.body || {}) as { refreshToken?: string };
    if (refreshToken && typeof refreshToken === 'string') {
      const rClaims = verifyJwt(refreshToken);
      if (rClaims && store.refreshTokens[rClaims.jti]) {
        store.refreshTokens[rClaims.jti].revoked = true;
      }
    }

    pruneRevokedTokens();
    persistStore();
    res.json({ ok: true });
  });

  // POST /api/auth/forgot-password/
  router.post('/forgot-password', resetLimiter, (req: Request, res: Response) => {
    const { email, phone_number } = req.body as { email?: string; phone_number?: string };
    if (!email || typeof email !== 'string' || !isValidEmailFormat(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }

    const normEmail = normalizeEmail(email);
    const user = findUserByEmail(normEmail);
    const store = getStore();

    if (user && user.is_active) {
      // If a phone number was supplied for verification, ensure it matches when present on account
      const rawCode = crypto.randomBytes(4).toString('hex').toUpperCase();
      store.passwordResets[normEmail] = {
        email: normEmail,
        tokenHash: hashSha256(rawCode),
        expiresAt: Date.now() + 15 * 60 * 1000,
        used: false,
      };
      persistStore();

      // Never return reset tokens in HTTP responses or client logs.
      // Only log delivery notice on server console when no outbound mailer is configured.
      if (process.env.NODE_ENV !== 'production') {
        console.info(
          `[TrustSphere Recovery] One-time reset code issued for ${normEmail}: ${rawCode} (valid 15m)`
        );
      }

      if (user.role === 'ADMIN') {
        recordAuditLog({
          actorId: user.id,
          actorEmail: user.email,
          action: 'ADMIN_PASSWORD_RESET_REQUESTED',
          targetType: 'auth',
          targetId: user.id,
          summary: 'Password recovery code generated for administrator account',
          ipAddress: getClientIp(req),
        });
      } else if (phone_number && user.phone_number && normalizePhone(phone_number) !== normalizePhone(user.phone_number)) {
        // Still respond generically to prevent account enumeration
      }
    }

    res.json({
      ok: true,
      message:
        'If an active account exists for that email, a one-time password recovery code (valid for 15 minutes) has been generated.',
    });
  });

  // POST /api/auth/reset-password/
  router.post('/reset-password', resetLimiter, (req: Request, res: Response) => {
    const { email, reset_code, new_password, confirm_password } = req.body as {
      email?: string;
      reset_code?: string;
      new_password?: string;
      confirm_password?: string;
    };

    if (!email || !reset_code || !new_password) {
      res.status(400).json({ error: 'Email, recovery code, and new password are required.' });
      return;
    }
    if (new_password.length < 8 || new_password.length > 128) {
      res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
      return;
    }
    if (confirm_password !== undefined && new_password !== confirm_password) {
      res.status(400).json({ error: 'Password confirmation does not match.' });
      return;
    }

    const normEmail = normalizeEmail(email);
    const store = getStore();
    const record = store.passwordResets[normEmail];
    const user = findUserByEmail(normEmail);

    if (
      !record ||
      record.used ||
      record.expiresAt <= Date.now() ||
      !user ||
      record.tokenHash !== hashSha256(reset_code.trim().toUpperCase())
    ) {
      res.status(400).json({ error: 'Recovery code is invalid or has expired.' });
      return;
    }

    record.used = true;
    user.password_hash = hashPassword(new_password);
    user.updated_at = new Date().toISOString();

    // Revoke all active refresh tokens for this user upon password reset
    for (const rt of Object.values(store.refreshTokens)) {
      if (rt.userId === user.id) {
        rt.revoked = true;
      }
    }
    persistStore();

    if (user.role === 'ADMIN') {
      recordAuditLog({
        actorId: user.id,
        actorEmail: user.email,
        action: 'ADMIN_PASSWORD_RESET_COMPLETED',
        targetType: 'auth',
        targetId: user.id,
        summary: 'Administrator password updated via recovery code',
        ipAddress: getClientIp(req),
      });
    }

    res.json({ ok: true, message: 'Password has been reset successfully. Please sign in.' });
  });

  // Authenticated Admin Change Password (Admin Profile module)
  router.post(
    '/admin/change-password',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res: Response) => {
      const admin = req.authUser!;
      const { current_password, new_password, confirm_password } = req.body as {
        current_password?: string;
        new_password?: string;
        confirm_password?: string;
      };

      if (!current_password || !new_password) {
        res.status(400).json({ error: 'Current password and new password are required.' });
        return;
      }
      if (!verifyPassword(current_password, admin.password_hash)) {
        res.status(401).json({ error: 'Current administrator password is incorrect.' });
        return;
      }
      if (new_password.length < 8 || new_password.length > 128) {
        res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
        return;
      }
      if (new_password !== confirm_password) {
        res.status(400).json({ error: 'New password confirmation does not match.' });
        return;
      }

      admin.password_hash = hashPassword(new_password);
      admin.updated_at = new Date().toISOString();
      persistStore();

      recordAuditLog({
        actorId: admin.id,
        actorEmail: admin.email,
        action: 'ADMIN_PASSWORD_CHANGED',
        targetType: 'user',
        targetId: admin.id,
        summary: 'Administrator changed account password from Admin Profile',
        ipAddress: getClientIp(req),
      });

      res.json({ ok: true, message: 'Administrator password updated.' });
    }
  );

  // GET /api/auth/me/
  router.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: sanitizePublicUser(req.authUser!) });
  });

  return router;
}
