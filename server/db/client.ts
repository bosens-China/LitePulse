import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { setPersistedJwtSecret } from '../utils/auth.ts';
import { logger } from '../utils/logger.ts';

const DEFAULT_RETENTION_DAYS = 180;
const CLEANUP_INTERVAL_MS = 6 * 3_600_000; // every 6 hours

let dbInstance: Database.Database | null = null;
let cleanupTimer: ReturnType<typeof setInterval> | null = null;

function resolveDbPath(): string {
  const configured = process.env.LITEPULSE_DB_PATH?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.resolve(process.cwd(), 'data', 'litepulse.db');
}

function getTableColumns(db: Database.Database, tableName: string): Set<string> {
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  return new Set(rows.map((row) => row.name));
}

function ensureColumn(
  db: Database.Database,
  tableName: string,
  columnName: string,
  columnDef: string
): void {
  const cols = getTableColumns(db, tableName);
  if (!cols.has(columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDef}`);
  }
}

function runMigrations(db: Database.Database): void {
  // V2 project metadata columns (idempotent for existing V1 databases)
  ensureColumn(db, 'projects', 'repo', 'TEXT');
  ensureColumn(db, 'projects', 'homepage', 'TEXT');
  ensureColumn(db, 'projects', 'allowed_origins', `TEXT DEFAULT '[]'`);
  ensureColumn(db, 'projects', 'integration_mode', 'TEXT');
  ensureColumn(db, 'projects', 'sdk_version', 'TEXT');
  ensureColumn(db, 'projects', 'last_event_at', 'INTEGER');

  // V2 event telemetry columns
  ensureColumn(db, 'events', 'utm_source', 'TEXT');
  ensureColumn(db, 'events', 'utm_medium', 'TEXT');
  ensureColumn(db, 'events', 'utm_campaign', 'TEXT');
  ensureColumn(db, 'events', 'arch', 'TEXT');
  ensureColumn(db, 'events', 'device_type', 'TEXT');
  ensureColumn(db, 'events', 'duration_ms', 'INTEGER');
  ensureColumn(db, 'events', 'session_id', 'TEXT');

  // V2 tables & indexes
  db.exec(`
    CREATE TABLE IF NOT EXISTS agent_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      prefix TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      scopes TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      last_used_at INTEGER,
      revoked_at INTEGER,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS project_funnels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      steps TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_projects_repo ON projects (repo);
    CREATE INDEX IF NOT EXISTS idx_events_project_created ON events (project_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_events_project_event_name ON events (project_id, event_name);
    CREATE INDEX IF NOT EXISTS idx_events_project_client_id ON events (project_id, client_id);
    CREATE INDEX IF NOT EXISTS idx_events_project_user_created ON events (project_id, user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_events_project_session ON events (project_id, session_id);
    CREATE INDEX IF NOT EXISTS idx_events_created_at ON events (created_at);
    CREATE INDEX IF NOT EXISTS idx_agent_tokens_hash ON agent_tokens (token_hash);
    CREATE INDEX IF NOT EXISTS idx_project_funnels_project ON project_funnels (project_id);
  `);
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
      repo TEXT,
      homepage TEXT,
      allowed_origins TEXT DEFAULT '[]',
      integration_mode TEXT,
      sdk_version TEXT,
      last_event_at INTEGER,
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
      utm_source TEXT,
      utm_medium TEXT,
      utm_campaign TEXT,
      arch TEXT,
      device_type TEXT,
      duration_ms INTEGER,
      session_id TEXT,
      props TEXT,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
  `);

  runMigrations(db);

  db.prepare(
    `INSERT OR IGNORE INTO system_settings (key, value) VALUES ('allow_registration', 'true')`
  ).run();
  db.prepare(`INSERT OR IGNORE INTO system_settings (key, value) VALUES ('retention_days', ?)`).run(
    String(DEFAULT_RETENTION_DAYS)
  );

  const existingSalt = db
    .prepare(`SELECT value FROM system_settings WHERE key = 'uv_salt'`)
    .get() as { value: string } | undefined;
  if (!existingSalt?.value) {
    const generatedSalt = crypto.randomBytes(24).toString('hex');
    db.prepare(`INSERT OR REPLACE INTO system_settings (key, value) VALUES ('uv_salt', ?)`).run(
      generatedSalt
    );
  }

  const existingJwtSecret = db
    .prepare(`SELECT value FROM system_settings WHERE key = 'jwt_secret'`)
    .get() as { value: string } | undefined;
  if (existingJwtSecret?.value && existingJwtSecret.value.length >= 16) {
    setPersistedJwtSecret(existingJwtSecret.value);
  } else {
    const generatedJwtSecret = crypto.randomBytes(32).toString('hex');
    db.prepare(`INSERT OR REPLACE INTO system_settings (key, value) VALUES ('jwt_secret', ?)`).run(
      generatedJwtSecret
    );
    setPersistedJwtSecret(generatedJwtSecret);
  }

  dbInstance = db;

  // Start background retention cleanup timer outside of test runners
  if (!process.env.VITEST && process.env.NODE_ENV !== 'test') {
    startRetentionCleanupScheduler();
  }

  return db;
}

export function closeDatabase(): void {
  stopRetentionCleanupScheduler();
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
  setPersistedJwtSecret(null);
}

export function getDb(): Database.Database {
  return dbInstance ?? initDatabase();
}

export function getUvSalt(): string {
  const envSalt = process.env.LITEPULSE_SALT?.trim();
  if (envSalt) {
    return envSalt;
  }
  const row = getDb().prepare(`SELECT value FROM system_settings WHERE key = 'uv_salt'`).get() as
    | { value: string }
    | undefined;
  return row?.value || 'litepulse-default-salt';
}

export function getSetting(key: string): string | null {
  const row = getDb().prepare(`SELECT value FROM system_settings WHERE key = ?`).get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : null;
}

export function setSetting(key: string, value: string): void {
  getDb()
    .prepare(`INSERT OR REPLACE INTO system_settings (key, value) VALUES (?, ?)`)
    .run(key, value);
}

export function getRetentionDays(): number {
  const raw = getSetting('retention_days');
  if (raw === null) {
    return DEFAULT_RETENTION_DAYS;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return DEFAULT_RETENTION_DAYS;
  }
  return Math.trunc(parsed);
}

export function cleanupExpiredEvents(nowMs = Date.now()): {
  deleted: number;
  retentionDays: number;
  cutoffMs: number | null;
} {
  const retentionDays = getRetentionDays();
  if (retentionDays <= 0) {
    return { deleted: 0, retentionDays: 0, cutoffMs: null };
  }
  const cutoffMs = nowMs - retentionDays * 86_400_000;
  const result = getDb().prepare(`DELETE FROM events WHERE created_at < ?`).run(cutoffMs);
  return { deleted: result.changes, retentionDays, cutoffMs };
}

export function startRetentionCleanupScheduler(intervalMs = CLEANUP_INTERVAL_MS): void {
  stopRetentionCleanupScheduler();
  cleanupTimer = setInterval(() => {
    try {
      const res = cleanupExpiredEvents();
      if (res.deleted > 0) {
        logger.info('Retention cleanup completed', {
          deleted: res.deleted,
          retentionDays: res.retentionDays,
        });
      }
    } catch (err) {
      logger.error('Retention cleanup failed', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }, intervalMs);
  if (typeof cleanupTimer.unref === 'function') {
    cleanupTimer.unref();
  }
}

export function stopRetentionCleanupScheduler(): void {
  if (cleanupTimer) {
    clearInterval(cleanupTimer);
    cleanupTimer = null;
  }
}
