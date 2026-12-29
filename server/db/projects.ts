import type {
  IntegrationMode,
  Project,
  ProjectStatus,
  ProjectType,
  UserRole,
} from '../../shared/types.ts';
import { getDb } from './client.ts';

interface DbProjectRow {
  id: number;
  user_id: number;
  name: string;
  type: ProjectType;
  app_key: string;
  status: ProjectStatus;
  share_token: string | null;
  repo: string | null;
  homepage: string | null;
  allowed_origins: string | null;
  integration_mode: IntegrationMode | null;
  sdk_version: string | null;
  last_event_at: number | null;
  created_at: number;
}

const PROJECT_SELECT_COLUMNS = `
  id, user_id, name, type, app_key, status, share_token,
  repo, homepage, allowed_origins, integration_mode, sdk_version, last_event_at, created_at
`;

function parseAllowedOrigins(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item): item is string => typeof item === 'string' && item.trim() !== ''
      );
    }
  } catch {
    // Ignore malformed JSON
  }
  return [];
}

function mapProjectRow(row: DbProjectRow): Project {
  return {
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    type: row.type,
    app_key: row.app_key,
    status: row.status,
    share_token: row.share_token ?? null,
    repo: row.repo ?? null,
    homepage: row.homepage ?? null,
    allowed_origins: parseAllowedOrigins(row.allowed_origins),
    integration_mode: row.integration_mode ?? null,
    sdk_version: row.sdk_version ?? null,
    last_event_at: row.last_event_at ?? null,
    created_at: row.created_at,
  };
}

export function listProjectsForUser(user: { id: number; role: UserRole }): Project[] {
  if (user.role === 'admin') {
    const rows = getDb()
      .prepare(
        `SELECT ${PROJECT_SELECT_COLUMNS}
         FROM projects
         ORDER BY created_at DESC`
      )
      .all() as DbProjectRow[];
    return rows.map(mapProjectRow);
  }
  const rows = getDb()
    .prepare(
      `SELECT ${PROJECT_SELECT_COLUMNS}
       FROM projects
       WHERE user_id = ?
       ORDER BY created_at DESC`
    )
    .all(user.id) as DbProjectRow[];
  return rows.map(mapProjectRow);
}

export function findProjectById(id: number): Project | null {
  const row = getDb()
    .prepare(
      `SELECT ${PROJECT_SELECT_COLUMNS}
       FROM projects
       WHERE id = ?`
    )
    .get(id) as DbProjectRow | undefined;
  return row ? mapProjectRow(row) : null;
}

export function findProjectByAppKey(appKey: string): Project | null {
  const row = getDb()
    .prepare(
      `SELECT ${PROJECT_SELECT_COLUMNS}
       FROM projects
       WHERE app_key = ?`
    )
    .get(appKey) as DbProjectRow | undefined;
  return row ? mapProjectRow(row) : null;
}

export function findProjectByShareToken(shareToken: string): Project | null {
  const row = getDb()
    .prepare(
      `SELECT ${PROJECT_SELECT_COLUMNS}
       FROM projects
       WHERE share_token = ?`
    )
    .get(shareToken) as DbProjectRow | undefined;
  return row ? mapProjectRow(row) : null;
}

export function findProjectByRepo(
  repo: string,
  user?: { id: number; role: UserRole }
): Project | null {
  const cleanRepo = repo.trim();
  if (!cleanRepo) return null;

  if (!user || user.role === 'admin') {
    const row = getDb()
      .prepare(
        `SELECT ${PROJECT_SELECT_COLUMNS}
         FROM projects
         WHERE LOWER(repo) = LOWER(?)
         ORDER BY created_at ASC
         LIMIT 1`
      )
      .get(cleanRepo) as DbProjectRow | undefined;
    return row ? mapProjectRow(row) : null;
  }

  const row = getDb()
    .prepare(
      `SELECT ${PROJECT_SELECT_COLUMNS}
       FROM projects
       WHERE user_id = ? AND LOWER(repo) = LOWER(?)
       ORDER BY created_at ASC
       LIMIT 1`
    )
    .get(user.id, cleanRepo) as DbProjectRow | undefined;
  return row ? mapProjectRow(row) : null;
}

export function findProjectByName(
  name: string,
  user?: { id: number; role: UserRole }
): Project | null {
  const cleanName = name.trim();
  if (!cleanName) return null;

  if (!user || user.role === 'admin') {
    const row = getDb()
      .prepare(
        `SELECT ${PROJECT_SELECT_COLUMNS}
         FROM projects
         WHERE LOWER(name) = LOWER(?)
         ORDER BY created_at ASC
         LIMIT 1`
      )
      .get(cleanName) as DbProjectRow | undefined;
    return row ? mapProjectRow(row) : null;
  }

  const row = getDb()
    .prepare(
      `SELECT ${PROJECT_SELECT_COLUMNS}
       FROM projects
       WHERE user_id = ? AND LOWER(name) = LOWER(?)
       ORDER BY created_at ASC
       LIMIT 1`
    )
    .get(user.id, cleanName) as DbProjectRow | undefined;
  return row ? mapProjectRow(row) : null;
}

export function findProjectByNameWithoutRepo(
  name: string,
  user?: { id: number; role: UserRole }
): Project | null {
  const cleanName = name.trim();
  if (!cleanName) return null;

  if (!user || user.role === 'admin') {
    const row = getDb()
      .prepare(
        `SELECT ${PROJECT_SELECT_COLUMNS}
         FROM projects
         WHERE LOWER(name) = LOWER(?) AND (repo IS NULL OR repo = '')
         ORDER BY created_at ASC
         LIMIT 1`
      )
      .get(cleanName) as DbProjectRow | undefined;
    return row ? mapProjectRow(row) : null;
  }

  const row = getDb()
    .prepare(
      `SELECT ${PROJECT_SELECT_COLUMNS}
       FROM projects
       WHERE user_id = ? AND LOWER(name) = LOWER(?) AND (repo IS NULL OR repo = '')
       ORDER BY created_at ASC
       LIMIT 1`
    )
    .get(user.id, cleanName) as DbProjectRow | undefined;
  return row ? mapProjectRow(row) : null;
}

export function createProject(params: {
  userId: number;
  name: string;
  type: ProjectType;
  appKey: string;
  repo?: string | null;
  homepage?: string | null;
  allowedOrigins?: string[];
  integrationMode?: IntegrationMode | null;
  sdkVersion?: string | null;
}): Project {
  const createdAt = Date.now();
  const repo = params.repo ?? null;
  const homepage = params.homepage ?? null;
  const allowedOrigins = params.allowedOrigins ?? [];
  const integrationMode = params.integrationMode ?? null;
  const sdkVersion = params.sdkVersion ?? null;

  const result = getDb()
    .prepare(
      `INSERT INTO projects (
         user_id, name, type, app_key, status, share_token,
         repo, homepage, allowed_origins, integration_mode, sdk_version, last_event_at, created_at
       )
       VALUES (?, ?, ?, ?, 'active', NULL, ?, ?, ?, ?, ?, NULL, ?)`
    )
    .run(
      params.userId,
      params.name,
      params.type,
      params.appKey,
      repo,
      homepage,
      JSON.stringify(allowedOrigins),
      integrationMode,
      sdkVersion,
      createdAt
    );

  return {
    id: Number(result.lastInsertRowid),
    user_id: params.userId,
    name: params.name,
    type: params.type,
    app_key: params.appKey,
    status: 'active',
    share_token: null,
    repo,
    homepage,
    allowed_origins: allowedOrigins,
    integration_mode: integrationMode,
    sdk_version: sdkVersion,
    last_event_at: null,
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
    repo: string | null;
    homepage: string | null;
    allowed_origins: string[];
    integration_mode: IntegrationMode | null;
    sdk_version: string | null;
    last_event_at: number | null;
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
  const nextRepo = patch.repo !== undefined ? patch.repo : existing.repo;
  const nextHomepage = patch.homepage !== undefined ? patch.homepage : existing.homepage;
  const nextAllowedOrigins =
    patch.allowed_origins !== undefined ? patch.allowed_origins : existing.allowed_origins;
  const nextIntegrationMode =
    patch.integration_mode !== undefined ? patch.integration_mode : existing.integration_mode;
  const nextSdkVersion = patch.sdk_version !== undefined ? patch.sdk_version : existing.sdk_version;
  const nextLastEventAt =
    patch.last_event_at !== undefined ? patch.last_event_at : existing.last_event_at;

  getDb()
    .prepare(
      `UPDATE projects
       SET name = ?, type = ?, status = ?, app_key = ?, share_token = ?,
           repo = ?, homepage = ?, allowed_origins = ?, integration_mode = ?,
           sdk_version = ?, last_event_at = ?
       WHERE id = ?`
    )
    .run(
      nextName,
      nextType,
      nextStatus,
      nextAppKey,
      nextShareToken,
      nextRepo,
      nextHomepage,
      JSON.stringify(nextAllowedOrigins),
      nextIntegrationMode,
      nextSdkVersion,
      nextLastEventAt,
      id
    );

  return findProjectById(id);
}

export function ensureProject(params: {
  user: { id: number; role: UserRole };
  name?: string;
  repo?: string | null;
  type: ProjectType;
  appKeyGenerator: () => string;
  homepage?: string | null;
  allowedOrigins?: string[];
  integrationMode?: IntegrationMode | null;
  sdkVersion?: string | null;
}): { project: Project; created: boolean } {
  const db = getDb();
  const tx = db.transaction(() => {
    let existing: Project | null = null;
    let shouldBackfillRepo = false;

    if (params.repo) {
      existing = findProjectByRepo(params.repo, params.user);
      if (!existing && params.name) {
        existing = findProjectByNameWithoutRepo(params.name, params.user);
        if (existing) {
          shouldBackfillRepo = true;
        }
      }
    } else if (params.name) {
      existing = findProjectByName(params.name, params.user);
    }

    if (existing) {
      const metadataPatch: Parameters<typeof updateProject>[1] = {};
      if (shouldBackfillRepo && params.repo) metadataPatch.repo = params.repo;
      if (params.homepage !== undefined) metadataPatch.homepage = params.homepage;
      if (params.allowedOrigins !== undefined)
        metadataPatch.allowed_origins = params.allowedOrigins;
      if (params.integrationMode !== undefined) {
        metadataPatch.integration_mode = params.integrationMode;
      }
      if (params.sdkVersion !== undefined) metadataPatch.sdk_version = params.sdkVersion;

      const updated =
        Object.keys(metadataPatch).length > 0
          ? (updateProject(existing.id, metadataPatch) ?? existing)
          : existing;
      return { project: updated, created: false };
    }

    const derivedName =
      params.name?.trim() ||
      params.repo?.split('/').filter(Boolean).pop()?.slice(0, 64) ||
      params.repo?.slice(0, 64) ||
      'Untitled Project';

    const createdProject = createProject({
      userId: params.user.id,
      name: derivedName,
      type: params.type,
      appKey: params.appKeyGenerator(),
      repo: params.repo ?? null,
      homepage: params.homepage ?? null,
      allowedOrigins: params.allowedOrigins ?? [],
      integrationMode: params.integrationMode ?? null,
      sdkVersion: params.sdkVersion ?? null,
    });
    return { project: createdProject, created: true };
  });

  return tx();
}

export function touchProjectIngestMeta(
  projectId: number,
  lastEventAt: number,
  sdkVersion?: string | null
): void {
  if (sdkVersion) {
    getDb()
      .prepare(
        `UPDATE projects
         SET last_event_at = CASE
               WHEN last_event_at IS NULL OR last_event_at < ? THEN ?
               ELSE last_event_at
             END,
             sdk_version = ?
         WHERE id = ?`
      )
      .run(lastEventAt, lastEventAt, sdkVersion, projectId);
    return;
  }

  getDb()
    .prepare(
      `UPDATE projects
       SET last_event_at = CASE
             WHEN last_event_at IS NULL OR last_event_at < ? THEN ?
             ELSE last_event_at
           END
       WHERE id = ?`
    )
    .run(lastEventAt, lastEventAt, projectId);
}

export function clearProjectEvents(projectId: number): number {
  const result = getDb().prepare(`DELETE FROM events WHERE project_id = ?`).run(projectId);
  getDb().prepare(`UPDATE projects SET last_event_at = NULL WHERE id = ?`).run(projectId);
  return result.changes;
}

export function deleteProjectById(id: number): boolean {
  const result = getDb().prepare(`DELETE FROM projects WHERE id = ?`).run(id);
  return result.changes > 0;
}
