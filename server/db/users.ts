import type { AuthUser, UserRole } from '../../shared/types.ts';
import { getDb } from './client.ts';

export interface DbUserRow extends AuthUser {
  password_hash: string;
}

export function getUserCount(): number {
  const row = getDb().prepare(`SELECT COUNT(*) AS count FROM users`).get() as { count: number };
  return row.count;
}

export function findUserByUsername(username: string): DbUserRow | null {
  const row = getDb()
    .prepare(`SELECT id, username, password_hash, role, created_at FROM users WHERE username = ?`)
    .get(username) as DbUserRow | undefined;
  return row ?? null;
}

export function findUserById(id: number): AuthUser | null {
  const row = getDb()
    .prepare(`SELECT id, username, role, created_at FROM users WHERE id = ?`)
    .get(id) as AuthUser | undefined;
  return row ?? null;
}

export function listUsers(): AuthUser[] {
  return getDb()
    .prepare(`SELECT id, username, role, created_at FROM users ORDER BY created_at ASC`)
    .all() as AuthUser[];
}

export function createUser(username: string, passwordHash: string, role: UserRole): AuthUser {
  const createdAt = Date.now();
  const result = getDb()
    .prepare(`INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)`)
    .run(username, passwordHash, role, createdAt);
  return {
    id: Number(result.lastInsertRowid),
    username,
    role,
    created_at: createdAt,
  };
}

export function createInitialAdmin(username: string, passwordHash: string): AuthUser | null {
  const db = getDb();
  const tx = db.transaction(() => {
    const countRow = db.prepare(`SELECT COUNT(*) AS count FROM users`).get() as { count: number };
    if (countRow.count > 0) {
      return null;
    }
    const createdAt = Date.now();
    const res = db
      .prepare(
        `INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, 'admin', ?)`
      )
      .run(username, passwordHash, createdAt);
    db.prepare(
      `INSERT OR REPLACE INTO system_settings (key, value) VALUES ('allow_registration', 'false')`
    ).run();
    return {
      id: Number(res.lastInsertRowid),
      username,
      role: 'admin' as UserRole,
      created_at: createdAt,
    };
  });
  return tx();
}

export function deleteUserById(id: number): boolean {
  const result = getDb().prepare(`DELETE FROM users WHERE id = ?`).run(id);
  return result.changes > 0;
}
