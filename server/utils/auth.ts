import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { UserRole } from '../../shared/types.ts';

const EPHEMERAL_JWT_SECRET = crypto.randomBytes(32).toString('hex');
let persistedJwtSecret: string | null = null;

export function setPersistedJwtSecret(secret: string | null): void {
  if (secret === null) {
    persistedJwtSecret = null;
    return;
  }
  const trimmed = secret.trim();
  if (trimmed.length >= 16) {
    persistedJwtSecret = trimmed;
  }
}

function getJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  return persistedJwtSecret ?? EPHEMERAL_JWT_SECRET;
}

export interface JwtPayload {
  sub: number;
  username: string;
  role: UserRole;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) {
    return false;
  }
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expected);
}

export function signToken(user: { id: number; username: string; role: UserRole }): string {
  const payload: JwtPayload = {
    sub: user.id,
    username: user.username,
    role: user.role,
  };
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '7d' });
}

export function verifyToken(token: string): JwtPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (typeof decoded !== 'object' || decoded === null) {
      return null;
    }
    const sub = Number(decoded.sub);
    const username = typeof decoded.username === 'string' ? decoded.username : '';
    const role = decoded.role === 'admin' || decoded.role === 'member' ? decoded.role : null;
    if (!Number.isInteger(sub) || sub <= 0 || !username || !role) {
      return null;
    }
    return { sub, username, role };
  } catch {
    return null;
  }
}

export function generateAppKey(): string {
  return `lp_${crypto.randomBytes(8).toString('hex')}`;
}

export function generateShareToken(): string {
  return crypto.randomBytes(16).toString('hex');
}
