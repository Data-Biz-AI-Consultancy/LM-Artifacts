import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  displayName: text('display_name').notNull(),
  role: text('role', { enum: ['user', 'admin'] }).notNull(),
  createdAt: text('created_at').notNull(),
})

export const apiTokens = sqliteTable('api_tokens', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull(),
  prefix: text('prefix').notNull(),
  lastUsedAt: text('last_used_at'),
  createdAt: text('created_at').notNull(),
})

export const folders = sqliteTable('folders', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id').notNull(),
  parentId: text('parent_id'),
  name: text('name').notNull(),
  createdAt: text('created_at').notNull(),
})

export const artifacts = sqliteTable('artifacts', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id').notNull(),
  folderId: text('folder_id'),
  title: text('title').notNull(),
  kind: text('kind', { enum: ['html'] }).notNull(),
  visibility: text('visibility', { enum: ['private', 'link'] }).notNull(),
  retentionDays: integer('retention_days'),
  lastActivityAt: text('last_activity_at').notNull(),
  expiresAt: text('expires_at'),
  currentVersionId: text('current_version_id'),
  shareToken: text('share_token'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
})

export const artifactVersions = sqliteTable('artifact_versions', {
  id: text('id').primaryKey(),
  artifactId: text('artifact_id').notNull(),
  storagePath: text('storage_path').notNull(),
  size: integer('size').notNull(),
  createdBy: text('created_by').notNull(),
  createdAt: text('created_at').notNull(),
})

export const artifactShares = sqliteTable(
  'artifact_shares',
  {
    id: text('id').primaryKey(),
    artifactId: text('artifact_id').notNull(),
    userId: text('user_id').notNull(),
    role: text('role', { enum: ['viewer', 'editor'] }).notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [uniqueIndex('artifact_shares_artifact_user').on(table.artifactId, table.userId)],
)

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  tokenHash: text('token_hash').notNull(),
  expiresAt: text('expires_at').notNull(),
})

export const instanceSettings = sqliteTable('instance_settings', {
  id: integer('id').primaryKey(),
  defaultRetentionDays: integer('default_retention_days').notNull(),
  maxUploadBytes: integer('max_upload_bytes').notNull(),
  allowSignup: integer('allow_signup', { mode: 'boolean' }).notNull(),
})
