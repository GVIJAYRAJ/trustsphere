import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AuthRole, BackendUserRecord } from './types.ts';

export const AUTHORIZED_ADMIN_EMAIL = 'gvijayraj2005@gmail.com';

// Ephemeral random signing key fallback if JWT_SECRET is not provided in process.env
const JWT_SIGNING_SECRET =
  process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
    ? process.env.JWT_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const ACCESS_TTL_SECONDS = 15 * 60; // 15 minutes
const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

export interface JwtClaims {
  sub: string;
  email: string;
  role: AuthRole;
  type: 'access' | 'refresh';
  jti: string;
  iat: number;
  exp: number;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(plain: string, storedHash: string): boolean {
  if (!plain || !storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(plain, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function hashSha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function signJwt(
  payload: Omit<JwtClaims, 'iat' | 'exp' | 'jti'>,
  ttlSeconds: number
): { token: string; claims: JwtClaims } {
  const now = Math.floor(Date.now() / 1000);
  const claims: JwtClaims = {
    ...payload,
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + ttlSeconds,
  };
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadB64 = base64UrlEncode(JSON.stringify(claims));
  const signature = crypto
    .createHmac('sha256', JWT_SIGNING_SECRET)
    .update(`${headerB64}.${payloadB64}`)
    .digest();
  const sigB64 = base64UrlEncode(signature);
  return { token: `${headerB64}.${payloadB64}.${sigB64}`, claims };
}

export function verifyJwt(token: string): JwtClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  try {
    const header = JSON.parse(base64UrlDecode(headerB64)) as { alg?: string; typ?: string };
    if (header.alg !== 'HS256' || header.typ !== 'JWT') return null;

    const expectedSig = crypto
      .createHmac('sha256', JWT_SIGNING_SECRET)
      .update(`${headerB64}.${payloadB64}`)
      .digest();
    const expectedB64 = base64UrlEncode(expectedSig);

    const actualBuf = Buffer.from(sigB64, 'utf8');
    const expectedBuf = Buffer.from(expectedB64, 'utf8');
    if (actualBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) return null;

    const claims = JSON.parse(base64UrlDecode(payloadB64)) as JwtClaims;
    const now = Math.floor(Date.now() / 1000);
    if (!claims.sub || !claims.role || !claims.jti || typeof claims.exp !== 'number') {
      return null;
    }
    if (claims.exp <= now) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}

export function issueTokenPair(user: BackendUserRecord) {
  const access = signJwt(
    { sub: user.id, email: user.email, role: user.role, type: 'access' },
    ACCESS_TTL_SECONDS
  );
  const refresh = signJwt(
    { sub: user.id, email: user.email, role: user.role, type: 'refresh' },
    REFRESH_TTL_SECONDS
  );
  return {
    accessToken: access.token,
    refreshToken: refresh.token,
    accessJti: access.claims.jti,
    refreshJti: refresh.claims.jti,
    accessExpiresAt: access.claims.exp * 1000,
    refreshExpiresAt: refresh.claims.exp * 1000,
  };
}

export function sanitizePublicUser(user: BackendUserRecord) {
  return {
    id: user.id,
    full_name: user.full_name,
    email: user.email,
    phone_number: user.phone_number,
    role: user.role,
    is_active: user.is_active,
    is_verified: user.is_verified,
    preferred_language: user.preferred_language,
    accepted_terms: user.accepted_terms,
    active_group_id: user.active_group_id,
    notify_safe_zones: user.notify_safe_zones,
    notify_journeys: user.notify_journeys,
    notify_sos: user.notify_sos,
    notify_low_battery: user.notify_low_battery,
    hide_address_on_lock_screen: user.hide_address_on_lock_screen,
    auth_provider: user.auth_provider,
    photo_url: user.photo_url,
    created_at: user.created_at,
    updated_at: user.updated_at,
    last_login_at: user.last_login_at,
  };
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizePhone(phone: string): string {
  return phone.replace(/[\s\-()]/g, '').trim();
}

export function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// In-memory sliding window rate limiter for sensitive auth endpoints
const rateBuckets = new Map<string, number[]>();

export function createRateLimiter(options: {
  keyPrefix: string;
  maxAttempts: number;
  windowMs: number;
}) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.ip ||
      'unknown';
    const rawIdentifier =
      typeof req.body?.email === 'string'
        ? req.body.email
        : typeof req.body?.identifier === 'string'
        ? req.body.identifier
        : '';
    const key = `${options.keyPrefix}:${ip}:${normalizeEmail(rawIdentifier).slice(0, 80)}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const timestamps = (rateBuckets.get(key) || []).filter((t) => t > cutoff);

    if (timestamps.length >= options.maxAttempts) {
      const oldest = timestamps[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Too many authentication attempts. Please try again in ${retryAfterSec} seconds.`,
      });
      return;
    }

    timestamps.push(now);
    rateBuckets.set(key, timestamps);
    next();
  };
}

export function getClientIp(req: Request): string {
  return (
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req.socket?.remoteAddress ||
    'unknown'
  );
}
