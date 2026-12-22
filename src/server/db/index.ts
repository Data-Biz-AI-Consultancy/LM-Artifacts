import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { join } from 'node:path'
import { config, ensureDataDir } from '../env.js'
import * as schema from './schema.js'

const MIGRATION_SQL = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS api_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  prefix TEXT NOT NULL,
  last_used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  parent_id TEXT,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS artifacts (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  folder_id TEXT,
  title TEXT NOT NULL,
  kind TEXT NOT NULL,
  visibility TEXT NOT NULL,
  retention_days INTEGER,
  last_activity_at TEXT NOT NULL,
  expires_at TEXT,
  current_version_id TEXT,
  share_token TEXT UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS artifact_versions (
  id TEXT PRIMARY KEY,
  artifact_id TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS artifact_shares (
  id TEXT PRIMARY KEY,
  artifact_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS artifact_shares_artifact_user
  ON artifact_shares (artifact_id, user_id);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS instance_settings (
  id INTEGER PRIMARY KEY,
  default_retention_days INTEGER NOT NULL,
  max_upload_bytes INTEGER NOT NULL,
  allow_signup INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS artifacts_owner_id ON artifacts (owner_id);
CREATE INDEX IF NOT EXISTS artifacts_folder_id ON artifacts (folder_id);
CREATE INDEX IF NOT EXISTS artifacts_expires_at ON artifacts (expires_at);
CREATE INDEX IF NOT EXISTS folders_owner_parent ON folders (owner_id, parent_id);
CREATE INDEX IF NOT EXISTS sessions_token_hash ON sessions (token_hash);
CREATE INDEX IF NOT EXISTS api_tokens_token_hash ON api_tokens (token_hash);
`

ensureDataDir()

export const sqlite = new Database(join(config.dataDir, 'lm-artifacts.db'))
sqlite.pragma('foreign_keys = ON')
sqlite.pragma('journal_mode = WAL')
sqlite.exec(MIGRATION_SQL)

const existing = sqlite.prepare('SELECT id FROM instance_settings WHERE id = 1').get()
if (!existing) {
  sqlite
    .prepare(
      `INSERT INTO instance_settings (id, default_retention_days, max_upload_bytes, allow_signup)
       VALUES (1, ?, ?, 1)`,
    )
    .run(config.defaultRetentionDays, config.maxUploadBytes)
}

export const db = drizzle(sqlite, { schema })
export { schema }
