import { describe, expect, it } from 'vitest';
import {
  generateAppKey,
  generateShareToken,
  hashPassword,
  signToken,
  verifyPassword,
  verifyToken,
} from './auth.ts';

describe('auth utilities', () => {
  it('verifies scrypt password hashes and rejects invalid ones', () => {
    const hash1 = hashPassword('strong-pass-123');
    const hash2 = hashPassword('strong-pass-123');

    expect(hash1).not.toBe(hash2);
    expect(verifyPassword('strong-pass-123', hash1)).toBe(true);
    expect(verifyPassword('wrong-password', hash1)).toBe(false);
    expect(verifyPassword('strong-pass-123', 'malformed-hash')).toBe(false);
  });

  it('signs and verifies JWT round-trip', () => {
    const token = signToken({ id: 7, username: 'founder', role: 'admin' });
    expect(verifyToken(token)).toEqual({ sub: 7, username: 'founder', role: 'admin' });
    expect(verifyToken('invalid.jwt.token')).toBeNull();
  });

  it('generates app keys and share tokens in expected format', () => {
    expect(generateAppKey()).toMatch(/^lp_[0-9a-f]{16}$/);
    expect(generateShareToken()).toMatch(/^[0-9a-f]{32}$/);
  });
});
