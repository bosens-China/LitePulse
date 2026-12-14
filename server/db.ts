import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import type {
  AuthUser,
  CustomEventRank,
  EventDetailItem,
  Project,
  ProjectStatsResponse,
  ProjectStatus,
  ProjectType,
  RankedItem,
  StatsRange,
  TrendPoint,
  UserRole,
} from '../shared/types.ts';

export interface DbUserRow extends AuthUser {
  password_hash: string;
}

export interface InsertEventRow {
  project_id: number;
  event_name: string;
  client_id: string;
  user_id: string | null;
  platform: string;
  app_version: string | null;
  os: string | null;
  browser: string | null;
  country: string;
  url: string | null;
  referer: string | null;
  props: string;
  created_at: number;
}

let dbInstance: Database.Database | null = null;

function resolveDbPath(): string {
  const configured = process.env.LITEPULSE_DB_PATH?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.resolve(process.cwd(), 'data', 'litepulse.db');
}

export function initDatabase(): Database.Database {
  if (dbInstance) {
    return dbInstance;
  }

  const dbPath = resolveDbPath();
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT DEFAULT 'admin',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      type TEXT DEFAULT 'web',
      app_key TEXT UNIQUE NOT NULL,
      status TEXT DEFAULT 'active',
      share_token TEXT UNIQUE,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      event_name TEXT NOT NULL,
      client_id TEXT NOT NULL,
      user_id TEXT,
      platform TEXT DEFAULT 'web',
      app_version TEXT,
      os TEXT,
      browser TEXT,
      country TEXT DEFAULT 'Unknown',
      url TEXT,
      referer TEXT,
      props TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_events_project_created ON events (project_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_events_project_event_name ON events (project_id, event_name);
    CREATE INDEX IF NOT EXISTS idx_events_project_client_id ON events (project_id, client_id);
  `);

  // Ensure default system settings exist
  db.prepare(`INSERT OR IGNORE INTO system_settings (key, value) VALUES ('allow_registration', 'true')`).run();

  const existingSalt = db
    .prepare(`SELECT value FROM system_settings WHERE key = 'uv_salt'`)
    .get() as { value: string } | undefined;
  if (!existingSalt?.value) {
    const generatedSalt = crypto.randomBytes(24).toString('hex');
    db.prepare(`INSERT OR REPLACE INTO system_settings (key, value) VALUES ('uv_salt', ?)`).run(generatedSalt);
  }

  dbInstance = db;
  return db;
}

export function getDb(): Database.Database {
  return dbInstance ?? initDatabase();
}

export function getUvSalt(): string {
  const envSalt = process.env.LITEPULSE_SALT?.trim();
  if (envSalt) {
    return envSalt;
  }
  const row = getDb()
    .prepare(`SELECT value FROM system_settings WHERE key = 'uv_salt'`)
    .get() as { value: string } | undefined;
  return row?.value || 'litepulse-default-salt';
}

export function getSetting(key: string): string | null {
  const row = getDb()
    .prepare(`SELECT value FROM system_settings WHERE key = ?`)
    .get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function setSetting(key: string, value: string): void {
  getDb()
    .prepare(`INSERT OR REPLACE INTO system_settings (key, value) VALUES (?, ?)`)
    .run(key, value);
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
      .prepare(`INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, 'admin', ?)`)
      .run(username, passwordHash, createdAt);
    db.prepare(`INSERT OR REPLACE INTO system_settings (key, value) VALUES ('allow_registration', 'false')`).run();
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
  patch: Partial<{ name: string; type: ProjectType; status: ProjectStatus; app_key: string; share_token: string | null }>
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

export function insertEventsBatch(rows: InsertEventRow[]): void {
  if (rows.length === 0) {
    return;
  }
  const db = getDb();
  const stmt = db.prepare(
    `INSERT INTO events (
       project_id, event_name, client_id, user_id, platform, app_version,
       os, browser, country, url, referer, props, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const tx = db.transaction((items: InsertEventRow[]) => {
    for (const row of items) {
      stmt.run(
        row.project_id,
        row.event_name,
        row.client_id,
        row.user_id,
        row.platform,
        row.app_version,
        row.os,
        row.browser,
        row.country,
        row.url,
        row.referer,
        row.props,
        row.created_at
      );
    }
  });
  tx(rows);
}

function getRangeWindow(range: StatsRange, nowMs = Date.now()): { sinceMs: number; bucketMode: 'hour' | 'day'; slots: { key: string; label: string }[] } {
  const slots: { key: string; label: string }[] = [];
  if (range === '24h') {
    const endHour = new Date(nowMs);
    endHour.setMinutes(0, 0, 0);
    const startHourMs = endHour.getTime() - 23 * 3_600_000;
    for (let i = 0; i < 24; i++) {
      const d = new Date(startHourMs + i * 3_600_000);
      const yyyy = d.getUTCFullYear();
      const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(d.getUTCDate()).padStart(2, '0');
      const hh = String(d.getUTCHours()).padStart(2, '0');
      slots.push({
        key: `${yyyy}-${mm}-${dd} ${hh}`,
        label: `${String(d.getHours()).padStart(2, '0')}:00`,
      });
    }
    return { sinceMs: startHourMs, bucketMode: 'hour', slots };
  }

  const days = range === '7d' ? 7 : 30;
  const endDay = new Date(nowMs);
  endDay.setUTCHours(0, 0, 0, 0);
  const startDayMs = endDay.getTime() - (days - 1) * 86_400_000;
  for (let i = 0; i < days; i++) {
    const d = new Date(startDayMs + i * 86_400_000);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    slots.push({
      key: `${yyyy}-${mm}-${dd}`,
      label: `${Number(mm)}/${Number(dd)}`,
    });
  }
  return { sinceMs: startDayMs, bucketMode: 'day', slots };
}

export function queryProjectStats(projectId: number, range: StatsRange): ProjectStatsResponse {
  const db = getDb();
  const { sinceMs, bucketMode, slots } = getRangeWindow(range);

  const summaryRow = db
    .prepare(
      `SELECT
         COUNT(DISTINCT client_id) AS uv,
         COUNT(*) AS pv,
         SUM(CASE WHEN event_name NOT LIKE '$%' THEN 1 ELSE 0 END) AS custom_events,
         COUNT(DISTINCT CASE WHEN user_id IS NOT NULL AND user_id != '' THEN user_id END) AS identified_users
       FROM events
       WHERE project_id = ? AND created_at >= ?`
    )
    .get(projectId, sinceMs) as {
    uv: number;
    pv: number;
    custom_events: number | null;
    identified_users: number;
  };

  const strftimeFormat = bucketMode === 'hour' ? '%Y-%m-%d %H' : '%Y-%m-%d';
  const trendRows = db
    .prepare(
      `SELECT
         strftime('${strftimeFormat}', created_at / 1000, 'unixepoch') AS bucket,
         COUNT(DISTINCT client_id) AS uv,
         COUNT(*) AS pv
       FROM events
       WHERE project_id = ? AND created_at >= ?
       GROUP BY bucket
       ORDER BY bucket ASC`
    )
    .all(projectId, sinceMs) as { bucket: string; uv: number; pv: number }[];

  const trendMap = new Map(trendRows.map((row) => [row.bucket, row]));
  const trend: TrendPoint[] = slots.map((slot) => {
    const hit = trendMap.get(slot.key);
    return {
      bucket: slot.key,
      label: slot.label,
      uv: hit?.uv ?? 0,
      pv: hit?.pv ?? 0,
    };
  });

  const topPages = db
    .prepare(
      `SELECT url AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ? AND url IS NOT NULL AND url != ''
       GROUP BY url
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs) as RankedItem[];

  const topReferers = db
    .prepare(
      `SELECT referer AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ? AND referer IS NOT NULL AND referer != ''
       GROUP BY referer
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs) as RankedItem[];

  const osBreakdown = db
    .prepare(
      `SELECT COALESCE(NULLIF(os, ''), 'Other') AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ?
       GROUP BY name
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs) as RankedItem[];

  const browserBreakdown = db
    .prepare(
      `SELECT COALESCE(NULLIF(browser, ''), 'Other') AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ?
       GROUP BY name
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs) as RankedItem[];

  const platformBreakdown = db
    .prepare(
      `SELECT COALESCE(NULLIF(platform, ''), 'web') AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ?
       GROUP BY name
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs) as RankedItem[];

  const versionBreakdown = db
    .prepare(
      `SELECT app_version AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ? AND app_version IS NOT NULL AND app_version != ''
       GROUP BY app_version
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs) as RankedItem[];

  const customEvents = db
    .prepare(
      `SELECT
         event_name,
         COUNT(*) AS count,
         COUNT(DISTINCT client_id) AS uv,
         MAX(created_at) AS last_seen
       FROM events
       WHERE project_id = ? AND created_at >= ? AND event_name NOT LIKE '$%'
       GROUP BY event_name
       ORDER BY count DESC
       LIMIT 30`
    )
    .all(projectId, sinceMs) as CustomEventRank[];

  return {
    range,
    summary: {
      uv: summaryRow.uv ?? 0,
      pv: summaryRow.pv ?? 0,
      customEvents: summaryRow.custom_events ?? 0,
      identifiedUsers: summaryRow.identified_users ?? 0,
    },
    trend,
    topPages,
    topReferers,
    osBreakdown,
    browserBreakdown,
    platformBreakdown,
    versionBreakdown,
    customEvents,
  };
}

export function queryRecentCustomEventDetails(
  projectId: number,
  eventName: string,
  limit = 20
): EventDetailItem[] {
  const rows = getDb()
    .prepare(
      `SELECT id, event_name, client_id, user_id, platform, app_version, os, browser, country, url, referer, props, created_at
       FROM events
       WHERE project_id = ? AND event_name = ?
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all(projectId, eventName, limit) as Array<Omit<EventDetailItem, 'props'> & { props: string | null }>;

  return rows.map((row) => {
    let parsed: Record<string, unknown> = {};
    if (row.props) {
      try {
        const obj = JSON.parse(row.props);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          parsed = obj as Record<string, unknown>;
        }
      } catch {
        parsed = {};
      }
    }
    return {
      ...row,
      props: parsed,
    };
  });
}
