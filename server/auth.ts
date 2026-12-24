import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, getSetting, hashSessionToken } from './db.ts';

export type SessionRole = 'super_admin' | 'circle_admin';

export const SESSION_COOKIE_NAME = 'hq_session';
const PERSISTENT_SESSION_DAYS = 30;
const PERSISTENT_SESSION_MS = PERSISTENT_SESSION_DAYS * 24 * 60 * 60 * 1000;

interface RateEntry {
  count: number;
  resetAt: number;
}

const loginAttempts = new Map<string, RateEntry>();
const MAX_ATTEMPTS = 10;
const WINDOW_MS = 5 * 60 * 1000;

export function getClientKey(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

export function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(key, { count: 0, resetAt: now + WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= MAX_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordFailedLogin(key: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearLoginAttempts(key: string): void {
  loginAttempts.delete(key);
}

export function getSessionTimeoutMs(): number {
  // Persistent safe session across browser restarts (default 30 days)
  return PERSISTENT_SESSION_MS;
}

function parseCookies(header: string | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  if (!header) return map;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) map[key] = decodeURIComponent(val);
  }
  return map;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http');
  const isHttps = proto.includes('https');
  const maxAgeSec = Math.floor(PERSISTENT_SESSION_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
    `SameSite=${isHttps ? 'None' : 'Lax'}`,
  ];
  if (isHttps) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http');
  const isHttps = proto.includes('https');
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    `SameSite=${isHttps ? 'None' : 'Lax'}`,
  ];
  if (isHttps) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function createAdminSession(
  role: SessionRole = 'super_admin',
  circleId: string | null = null
): { token: string; expiresAt: number; role: SessionRole; circleId: string | null; timeoutMinutes: number } {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(token);
  const now = Date.now();
  const expiresAt = now + PERSISTENT_SESSION_MS;

  // Opportunistic expired session cleanup
  db.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').run(now);

  db.prepare(
    'INSERT INTO admin_sessions (token_hash, role, circle_id, created_at, last_active_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(tokenHash, role, circleId, now, now, expiresAt);

  return {
    token,
    expiresAt,
    role,
    circleId,
    timeoutMinutes: Math.round(PERSISTENT_SESSION_MS / 60000),
  };
}

export function extractSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.length > 0) return token;
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return cookies[SESSION_COOKIE_NAME];
  }
  return null;
}

export function extractBearerToken(req: Request): string | null {
  return extractSessionToken(req);
}

export function lookupActiveSession(rawToken: string): {
  token_hash: string;
  role: SessionRole;
  circle_id: string | null;
  expires_at: number;
} | null {
  const tokenHash = hashSessionToken(rawToken);
  const row = db
    .prepare(
      'SELECT token_hash, role, circle_id, last_active_at, expires_at FROM admin_sessions WHERE token_hash = ?'
    )
    .get(tokenHash) as
    | {
        token_hash: string;
        role: string;
        circle_id: string | null;
        last_active_at: number;
        expires_at: number;
      }
    | undefined;

  if (!row) return null;
  if (row.expires_at < Date.now()) {
    db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  // If circle_admin, verify circle still exists, is active, and has password enabled
  if (row.role === 'circle_admin') {
    if (!row.circle_id) return null;
    const circle = db
      .prepare('SELECT id, is_archived, admin_password_enabled FROM circles WHERE id = ?')
      .get(row.circle_id) as
      | { id: string; is_archived: number; admin_password_enabled: number }
      | undefined;
    if (!circle || circle.is_archived || !circle.admin_password_enabled) {
      db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(tokenHash);
      return null;
    }
  }
  return {
    token_hash: row.token_hash,
    role: row.role === 'circle_admin' ? 'circle_admin' : 'super_admin',
    circle_id: row.circle_id || null,
    expires_at: row.expires_at,
  };
}

export function revokeAdminSession(token: string): void {
  const tokenHash = hashSessionToken(token);
  db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(tokenHash);
}

export function revokeAllOtherSessions(keepTokenHash: string): void {
  db.prepare(
    "DELETE FROM admin_sessions WHERE role = 'super_admin' AND token_hash != ?"
  ).run(keepTokenHash);
}

export function revokeCircleSessions(circleId: string): number {
  const info = db
    .prepare("DELETE FROM admin_sessions WHERE role = 'circle_admin' AND circle_id = ?")
    .run(circleId);
  return Number(info.changes || 0);
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractSessionToken(req);
  if (!token) {
    res.status(401).json({ error: 'يلزم تسجيل الدخول أولاً.' });
    return;
  }

  const session = lookupActiveSession(token);
  if (!session) {
    res.status(401).json({ error: 'انتهت صلاحية الجلسة، يرجى إعادة تسجيل الدخول.' });
    return;
  }

  const now = Date.now();
  // Slide expiry forward only once per 10 minutes to avoid unnecessary SQLite writes on every GET
  const shouldRefresh = session.expires_at - now < PERSISTENT_SESSION_MS - 10 * 60 * 1000;
  if (shouldRefresh) {
    const newExpires = now + PERSISTENT_SESSION_MS;
    db.prepare(
      'UPDATE admin_sessions SET last_active_at = ?, expires_at = ? WHERE token_hash = ?'
    ).run(now, newExpires, session.token_hash);
    res.locals.sessionExpiresAt = newExpires;
  } else {
    res.locals.sessionExpiresAt = session.expires_at;
  }

  res.locals.sessionTokenHash = session.token_hash;
  res.locals.sessionRole = session.role;
  res.locals.sessionCircleId = session.circle_id;
  res.locals.isDefaultPassword =
    session.role === 'super_admin' && getSetting('is_default_password', '0') === '1';
  next();
}

export function requireSuperAdmin(_req: Request, res: Response, next: NextFunction): void {
  if (res.locals.sessionRole !== 'super_admin') {
    res.status(403).json({
      error: 'هذه الصلاحية مخصصة للمشرف العام فقط.',
      code: 'FORBIDDEN_ROLE',
    });
    return;
  }
  next();
}

export function isCircleAdmin(res: Response): boolean {
  return res.locals.sessionRole === 'circle_admin';
}

export function getScopedCircleId(res: Response): string | null {
  return res.locals.sessionRole === 'circle_admin' ? String(res.locals.sessionCircleId || '') : null;
}

export function assertCircleAccess(res: Response, targetCircleId: string): boolean {
  if (res.locals.sessionRole === 'super_admin') return true;
  if (res.locals.sessionRole === 'circle_admin' && res.locals.sessionCircleId === targetCircleId) {
    return true;
  }
  res.status(403).json({
    error: 'غير مصرح لك بالوصول إلى بيانات هذه الحلقة.',
    code: 'FORBIDDEN_CIRCLE',
  });
  return false;
}
