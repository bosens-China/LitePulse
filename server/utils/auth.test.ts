import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateAppKey,
  generateShareToken,
  hashPassword,
  signToken,
  verifyPassword,
  verifyToken,
} from './auth.ts';

test('scrypt password hashing verifies correct passwords and rejects invalid ones', () => {
  const hash1 = hashPassword('strong-pass-123');
  const hash2 = hashPassword('strong-pass-123');

  assert.notEqual(hash1, hash2);
  assert.equal(verifyPassword('strong-pass-123', hash1), true);
  assert.equal(verifyPassword('wrong-password', hash1), false);
  assert.equal(verifyPassword('strong-pass-123', 'malformed-hash'), false);
});

test('JWT signing and verification round-trip', () => {
  const token = signToken({ id: 7, username: 'founder', role: 'admin' });
  const payload = verifyToken(token);
  assert.deepEqual(payload, { sub: 7, username: 'founder', role: 'admin' });
  assert.equal(verifyToken('invalid.jwt.token'), null);
});

test('generateAppKey and generateShareToken follow expected format', () => {
  const key = generateAppKey();
  assert.match(key, /^lp_[0-9a-f]{16}$/);

  const share = generateShareToken();
  assert.match(share, /^[0-9a-f]{32}$/);
});
