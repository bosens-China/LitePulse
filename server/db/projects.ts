import type { Project, ProjectStatus, ProjectType, UserRole } from '../../shared/types.ts';
import { getDb } from './client.ts';

export function listProjectsForUser(user: { id: number; role: UserRole }): Project[] {
  if (user.role === 'admin') {
    return getDb()
      .prepare(
        `SELECT id, user_id, name, type, app_key, status, share_token, created_at
         FROM projects
         ORDER BY created_at DESC`
      )
      .all() as Project[];
  }
  return getDb()
    .prepare(
      `SELECT id, user_id, name, type, app_key, status, share_token, created_at
       FROM projects
       WHERE user_id = ?
       ORDER BY created_at DESC`
    )
    .all(user.id) as Project[];
}

export function findProjectById(id: number): Project | null {
  const row = getDb()
    .prepare(
      `SELECT id, user_id, name, type, app_key, status, share_token, created_at
       FROM projects
       WHERE id = ?`
    )
    .get(id) as Project | undefined;
  return row ?? null;
}

export function findProjectByAppKey(appKey: string): Project | null {
  const row = getDb()
    .prepare(
      `SELECT id, user_id, name, type, app_key, status, share_token, created_at
       FROM projects
       WHERE app_key = ?`
    )
    .get(appKey) as Project | undefined;
  return row ?? null;
}

export function findProjectByShareToken(shareToken: string): Project | null {
  const row = getDb()
    .prepare(
      `SELECT id, user_id, name, type, app_key, status, share_token, created_at
       FROM projects
       WHERE share_token = ?`
    )
    .get(shareToken) as Project | undefined;
  return row ?? null;
}

export function createProject(params: {
  userId: number;
  name: string;
  type: ProjectType;
  appKey: string;
}): Project {
  const createdAt = Date.now();
  const result = getDb()
    .prepare(
      `INSERT INTO projects (user_id, name, type, app_key, status, share_token, created_at)
       VALUES (?, ?, ?, ?, 'active', NULL, ?)`
    )
    .run(params.userId, params.name, params.type, params.appKey, createdAt);

  return {
    id: Number(result.lastInsertRowid),
    user_id: params.userId,
    name: params.name,
    type: params.type,
    app_key: params.appKey,
    status: 'active',
    share_token: null,
    created_at: createdAt,
  };
}

export function updateProject(
  id: number,
  patch: Partial<{
    name: string;
    type: ProjectType;
    status: ProjectStatus;
    app_key: string;
    share_token: string | null;
  }>
): Project | null {
  const existing = findProjectById(id);
  if (!existing) {
    return null;
  }
  const nextName = patch.name ?? existing.name;
  const nextType = patch.type ?? existing.type;
  const nextStatus = patch.status ?? existing.status;
  const nextAppKey = patch.app_key ?? existing.app_key;
  const nextShareToken = patch.share_token !== undefined ? patch.share_token : existing.share_token;

  getDb()
    .prepare(
      `UPDATE projects
       SET name = ?, type = ?, status = ?, app_key = ?, share_token = ?
       WHERE id = ?`
    )
    .run(nextName, nextType, nextStatus, nextAppKey, nextShareToken, id);

  return findProjectById(id);
}

export function clearProjectEvents(projectId: number): number {
  const result = getDb().prepare(`DELETE FROM events WHERE project_id = ?`).run(projectId);
  return result.changes;
}

export function deleteProjectById(id: number): boolean {
  const result = getDb().prepare(`DELETE FROM projects WHERE id = ?`).run(id);
  return result.changes > 0;
}
