import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { setPersistedJwtSecret } from '../utils/auth.ts';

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

  db.prepare(
    `INSERT OR IGNORE INTO system_settings (key, value) VALUES ('allow_registration', 'true')`
  ).run();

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
  return db;
}

export function closeDatabase(): void {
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
