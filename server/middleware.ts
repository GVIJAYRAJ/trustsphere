import type { NextFunction, Request, Response } from 'express';
import { getClientIp, verifyJwt, type JwtClaims } from './security.ts';
import { getStore, recordAuditLog } from './store.ts';
import type { BackendUserRecord } from './types.ts';

export interface AuthenticatedRequest extends Request {
  authUser?: BackendUserRecord;
  authClaims?: JwtClaims;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = match[1].trim();
  const claims = verifyJwt(token);
  if (!claims || claims.type !== 'access') {
    res.status(401).json({ error: 'Session token is invalid or has expired.' });
    return;
  }

  const store = getStore();
  if (store.revokedAccessJtis[claims.jti]) {
    res.status(401).json({ error: 'Session has been logged out. Please sign in again.' });
    return;
  }

  const user = store.users[claims.sub];
  if (!user) {
    res.status(401).json({ error: 'Account no longer exists.' });
    return;
  }

  if (!user.is_active) {
    res.status(403).json({
      error: 'Your account has been deactivated by an administrator.',
      code: 'ACCOUNT_DEACTIVATED',
    });
    return;
  }

  // Enforce backend-stored role truth rather than trusting any stale claim alone
  if (user.role !== claims.role) {
    res.status(403).json({ error: 'Role mismatch detected. Please sign in again.' });
    return;
  }

  req.authUser = user;
  req.authClaims = claims;
  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = req.authUser;
  if (!user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  if (user.role !== 'ADMIN') {
    recordAuditLog({
      actorId: user.id,
      actorEmail: user.email,
      action: 'ADMIN_ACCESS_DENIED',
      targetType: 'route',
      targetId: req.originalUrl,
      summary: `Blocked non-admin user (${user.role}) from admin endpoint ${req.method} ${req.originalUrl}`,
      ipAddress: getClientIp(req),
    });
    res.status(403).json({
      error: 'Access denied. Administrator privileges are required for this resource.',
      code: 'FORBIDDEN_ADMIN_ONLY',
    });
    return;
  }

  next();
}

export function requireNormalUser(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = req.authUser;
  if (!user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (user.role !== 'USER') {
    res.status(403).json({
      error: 'This endpoint is scoped to standard TrustSphere user accounts.',
    });
    return;
  }
  next();
}
