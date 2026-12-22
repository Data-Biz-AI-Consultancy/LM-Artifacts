import { and, eq, gt } from 'drizzle-orm'
import type { Context } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import type { User } from '@lm-artifacts/shared'
import { db, schema } from './db/index.js'
import { hashPassword, sha256Hex, verifyPassword } from './crypto.js'
import { cookieSecure } from './env.js'
import { badRequest, conflict, forbidden, notFound, unauthorized } from './errors.js'
import { newId, newSecret, nowIso } from './ids.js'

export const SESSION_COOKIE = 'lm_session'
const SESSION_DAYS = 30
const TOKEN_PREFIX = 'lm_'

export type AuthUser = User & { passwordHash?: never }

function toUser(row: typeof schema.users.$inferSelect): User {
  return {
    id: row.id,
    email: row.email,
    name: row.displayName,
    role: row.role,
    createdAt: row.createdAt,
  }
}

export function getSettings() {
  const row = db.select().from(schema.instanceSettings).where(eq(schema.instanceSettings.id, 1)).get()
  if (!row) {
    return { defaultRetentionDays: 7, allowSignup: true, maxUploadBytes: 10 * 1024 * 1024 }
  }
  return {
    defaultRetentionDays: row.defaultRetentionDays,
    allowSignup: Boolean(row.allowSignup),
    maxUploadBytes: row.maxUploadBytes,
  }
}

export function updateSettings(patch: {
  defaultRetentionDays?: number
  allowSignup?: boolean
  maxUploadBytes?: number
}) {
  const current = getSettings()
  const next = {
    defaultRetentionDays: patch.defaultRetentionDays ?? current.defaultRetentionDays,
    allowSignup: patch.allowSignup ?? current.allowSignup,
    maxUploadBytes: patch.maxUploadBytes ?? current.maxUploadBytes,
  }
  if (!Number.isInteger(next.defaultRetentionDays) || next.defaultRetentionDays < 1) {
    throw badRequest('defaultRetentionDays must be a positive integer')
  }
  if (!Number.isInteger(next.maxUploadBytes) || next.maxUploadBytes < 1) {
    throw badRequest('maxUploadBytes must be a positive integer')
  }
  db.update(schema.instanceSettings)
    .set({
      defaultRetentionDays: next.defaultRetentionDays,
      allowSignup: next.allowSignup,
      maxUploadBytes: next.maxUploadBytes,
    })
    .where(eq(schema.instanceSettings.id, 1))
    .run()
  return next
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

function assertEmail(email: string): void {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw badRequest('Enter a valid email address')
}

function sessionExpiry(): string {
  return new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString()
}

export function createSession(userId: string): string {
  const token = newSecret(32)
  db.insert(schema.sessions)
    .values({
      id: newId(),
      userId,
      tokenHash: sha256Hex(token),
      expiresAt: sessionExpiry(),
    })
    .run()
  return token
}

export function setSessionCookie(c: Context, token: string): void {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: cookieSecure(),
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  })
}

export function clearSessionCookie(c: Context): void {
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
}

export function destroySession(token: string | undefined): void {
  if (!token) return
  db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, sha256Hex(token))).run()
}

function userFromSession(token: string): User | null {
  const row = db
    .select({
      session: schema.sessions,
      user: schema.users,
    })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.sessions.userId, schema.users.id))
    .where(and(eq(schema.sessions.tokenHash, sha256Hex(token)), gt(schema.sessions.expiresAt, nowIso())))
    .get()
  return row ? toUser(row.user) : null
}

function userFromApiToken(raw: string): User | null {
  const hash = sha256Hex(raw)
  const row = db
    .select({
      token: schema.apiTokens,
      user: schema.users,
    })
    .from(schema.apiTokens)
    .innerJoin(schema.users, eq(schema.apiTokens.userId, schema.users.id))
    .where(eq(schema.apiTokens.tokenHash, hash))
    .get()
  if (!row) return null
  db.update(schema.apiTokens)
    .set({ lastUsedAt: nowIso() })
    .where(eq(schema.apiTokens.id, row.token.id))
    .run()
  return toUser(row.user)
}

export function bearerToken(c: Context): string | null {
  const header = c.req.header('authorization')
  if (!header) return null
  const match = header.match(/^Bearer\s+(.+)$/i)
  return match?.[1]?.trim() || null
}

export async function resolveRestUser(c: Context): Promise<User | null> {
  const bearer = bearerToken(c)
  if (bearer) return userFromApiToken(bearer)
  const cookie = getCookie(c, SESSION_COOKIE)
  if (cookie) return userFromSession(cookie)
  return null
}

export function resolveMcpUser(c: Context): User | null {
  const bearer = bearerToken(c)
  if (!bearer) return null
  return userFromApiToken(bearer)
}

export async function requireRestUser(c: Context): Promise<User> {
  const user = await resolveRestUser(c)
  if (!user) throw unauthorized()
  return user
}

export function requireAdmin(user: User): void {
  if (user.role !== 'admin') throw forbidden('Admin access required')
}

export async function signup(input: { email: string; password: string; name: string }): Promise<User> {
  const email = normalizeEmail(input.email)
  const name = input.name.trim()
  assertEmail(email)
  if (!name) throw badRequest('Name is required')
  if (!input.password || input.password.length < 8) {
    throw badRequest('Password must be at least 8 characters')
  }

  const existingCount = db.select({ id: schema.users.id }).from(schema.users).all().length
  const settings = getSettings()
  if (existingCount > 0 && !settings.allowSignup) {
    throw forbidden('Signup is disabled on this instance')
  }

  const taken = db.select().from(schema.users).where(eq(schema.users.email, email)).get()
  if (taken) throw conflict('An account with that email already exists')

  const user = {
    id: newId(),
    email,
    passwordHash: await hashPassword(input.password),
    displayName: name,
    role: existingCount === 0 ? ('admin' as const) : ('user' as const),
    createdAt: nowIso(),
  }
  db.insert(schema.users).values(user).run()
  return toUser(user)
}

export async function login(input: { email: string; password: string }): Promise<User> {
  const email = normalizeEmail(input.email)
  const row = db.select().from(schema.users).where(eq(schema.users.email, email)).get()
  if (!row || !(await verifyPassword(input.password, row.passwordHash))) {
    throw unauthorized('Invalid email or password')
  }
  return toUser(row)
}

export function findUserByEmail(email: string): User | null {
  const row = db.select().from(schema.users).where(eq(schema.users.email, normalizeEmail(email))).get()
  return row ? toUser(row) : null
}

export function findUserById(id: string): User | null {
  const row = db.select().from(schema.users).where(eq(schema.users.id, id)).get()
  return row ? toUser(row) : null
}

export function listTokens(userId: string) {
  return db
    .select()
    .from(schema.apiTokens)
    .where(eq(schema.apiTokens.userId, userId))
    .all()
    .map((row) => ({
      id: row.id,
      name: row.name,
      prefix: row.prefix,
      lastUsedAt: row.lastUsedAt,
      createdAt: row.createdAt,
    }))
}

export function createToken(userId: string, name: string) {
  const trimmed = name.trim()
  if (!trimmed) throw badRequest('Token name is required')
  const raw = `${TOKEN_PREFIX}${newSecret(32)}`
  const record = {
    id: newId(),
    userId,
    name: trimmed,
    tokenHash: sha256Hex(raw),
    prefix: raw.slice(0, 10),
    lastUsedAt: null,
    createdAt: nowIso(),
  }
  db.insert(schema.apiTokens).values(record).run()
  return {
    token: raw,
    record: {
      id: record.id,
      name: record.name,
      prefix: record.prefix,
      lastUsedAt: record.lastUsedAt,
      createdAt: record.createdAt,
    },
  }
}

export function deleteToken(userId: string, tokenId: string): void {
  const row = db
    .select()
    .from(schema.apiTokens)
    .where(and(eq(schema.apiTokens.id, tokenId), eq(schema.apiTokens.userId, userId)))
    .get()
  if (!row) throw notFound('Token not found')
  db.delete(schema.apiTokens).where(eq(schema.apiTokens.id, tokenId)).run()
}
