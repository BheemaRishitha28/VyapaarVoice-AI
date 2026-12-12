import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { NextFunction, Request, Response } from 'express';
import { db, getSetting, setSetting } from './db.js';

export type UserRole = 'shopkeeper' | 'supplier' | 'receiver';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  display_name: string;
  org_name: string;
  supplier_id: string | null;
  phone?: string;
  address?: string;
  preferred_language?: string;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}

function getSecret(): string {
  const envSec = process.env.JWT_SECRET?.trim() || process.env.SESSION_SECRET?.trim();
  if (envSec) return envSec;
  let stored = getSetting('session_secret');
  if (!stored) {
    stored = crypto.randomBytes(32).toString('hex');
    setSetting('session_secret', stored);
  }
  return stored;
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, 10);
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const raw = String(storedHash || '');
  if (raw.startsWith('$2a$') || raw.startsWith('$2b$') || raw.startsWith('$2y$')) {
    try {
      return bcrypt.compareSync(password, raw);
    } catch {
      return false;
    }
  }
  const [salt, keyHex] = raw.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function createSessionToken(user: AuthUser, rememberMe = true): string {
  const ttlMs = rememberMe ? 30 * 24 * 3600 * 1000 : 12 * 3600 * 1000;
  const payload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    jti: crypto.randomUUID(),
    exp: Date.now() + ttlMs,
  };
  const bodyB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSecret()).update(bodyB64).digest('base64url');
  const token = `${bodyB64}.${sig}`;

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, role, expires_at, created_at) VALUES (?, ?, ?, ?, ?)`
  ).run(tokenHash, user.id, user.role, new Date(payload.exp).toISOString(), now);

  return token;
}

export function verifySessionToken(token: string): AuthUser | null {
  if (!token || !token.includes('.')) return null;
  const [bodyB64, sig] = token.split('.');
  if (!bodyB64 || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', getSecret()).update(bodyB64).digest('base64url');
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;

  let payload: { sub: string; exp: number };
  try {
    payload = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8')) as { sub: string; exp: number };
  } catch {
    return null;
  }
  if (!payload.exp || Date.now() > payload.exp) return null;

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  try {
    const revoked = db
      .prepare('SELECT token_hash FROM revoked_tokens WHERE token_hash = ?')
      .get(tokenHash) as { token_hash: string } | undefined;
    if (revoked) return null;
  } catch {
    // Ignore if table does not exist on older snapshot
  }

  const sess = db
    .prepare('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?')
    .get(tokenHash) as { user_id: string; expires_at: string } | undefined;
  if (sess && Date.parse(sess.expires_at) < Date.now()) return null;

  const userId = sess?.user_id || payload.sub;
  const user = db
    .prepare('SELECT id, email, role, display_name, org_name, supplier_id, phone, address, preferred_language FROM users WHERE id = ?')
    .get(userId) as AuthUser | undefined;
  return user || null;
}

export function revokeSessionToken(token: string): void {
  if (!token) return;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  try {
    db.prepare('INSERT OR IGNORE INTO revoked_tokens (token_hash, revoked_at) VALUES (?, ?)').run(
      tokenHash,
      new Date().toISOString()
    );
  } catch {
    // Ignore if table does not exist on older snapshot
  }
}

export function extractBearerOrQueryToken(req: Request): string {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7).trim();
  if (typeof req.query.token === 'string' && req.query.token.trim()) return req.query.token.trim();
  return '';
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerOrQueryToken(req);
  const user = verifySessionToken(token);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please log in.' });
    return;
  }
  req.authUser = user;
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const token = extractBearerOrQueryToken(req);
    const user = req.authUser || verifySessionToken(token);
    if (!user) {
      res.status(401).json({ error: 'Authentication required. Please log in.' });
      return;
    }
    req.authUser = user;
    if (!roles.includes(user.role)) {
      res.status(403).json({
        error: `Access denied for ${user.role} account. Required role: ${roles.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}
