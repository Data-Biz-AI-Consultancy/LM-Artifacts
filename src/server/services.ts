import {
  computeExpiresAt,
  daysRemaining,
  htmlToMarkdown,
  type ArtifactDetail,
  type ArtifactListScope,
  type ArtifactRole,
  type ArtifactShare,
  type ArtifactSummary,
  type ArtifactVersion,
  type ArtifactVisibility,
  type Folder,
  type ShareRole,
  type User,
} from '@lm-artifacts/shared'
import { and, eq, isNull } from 'drizzle-orm'
import { db, schema } from './db/index.js'
import { getSettings, findUserByEmail } from './auth.js'
import { badRequest, forbidden, notFound, payloadTooLarge } from './errors.js'
import { newId, newSecret, nowIso } from './ids.js'
import { storage, type StoredFile } from './storage/index.js'
import { sharePageUrl, viewUrlFor } from './urls.js'

type ArtifactRow = typeof schema.artifacts.$inferSelect

function asVisibility(value: string): ArtifactVisibility {
  return value === 'link' ? 'link' : 'private'
}

function asShareRole(value: string): ShareRole {
  return value === 'editor' ? 'editor' : 'viewer'
}

export function touchActivity(artifact: ArtifactRow, at = nowIso()): ArtifactRow {
  const expiresAt = computeExpiresAt(at, artifact.retentionDays)
  db.update(schema.artifacts)
    .set({ lastActivityAt: at, expiresAt, updatedAt: at })
    .where(eq(schema.artifacts.id, artifact.id))
    .run()
  return { ...artifact, lastActivityAt: at, expiresAt, updatedAt: at }
}

function ownerEmail(ownerId: string): string {
  const row = db.select().from(schema.users).where(eq(schema.users.id, ownerId)).get()
  return row?.email ?? ''
}

export function getArtifactRow(id: string): ArtifactRow {
  const row = db.select().from(schema.artifacts).where(eq(schema.artifacts.id, id)).get()
  if (!row) throw notFound('Artifact not found')
  return row
}

export function roleFor(user: User | null, artifact: ArtifactRow): ArtifactRole | null {
  if (!user) return null
  if (artifact.ownerId === user.id) return 'owner'
  const share = db
    .select()
    .from(schema.artifactShares)
    .where(and(eq(schema.artifactShares.artifactId, artifact.id), eq(schema.artifactShares.userId, user.id)))
    .get()
  if (!share) return null
  return asShareRole(share.role)
}

export function requireRole(user: User, artifact: ArtifactRow, allowed: ArtifactRole[]): ArtifactRole {
  const role = roleFor(user, artifact)
  if (!role || !allowed.includes(role)) {
    if (!role) throw notFound('Artifact not found')
    throw forbidden()
  }
  return role
}

function toSummary(artifact: ArtifactRow, role: ArtifactRole, userId?: string): ArtifactSummary {
  return {
    id: artifact.id,
    title: artifact.title,
    folderId: artifact.folderId,
    ownerId: artifact.ownerId,
    ownerEmail: ownerEmail(artifact.ownerId),
    visibility: asVisibility(artifact.visibility),
    retentionDays: artifact.retentionDays,
    lastActivityAt: artifact.lastActivityAt,
    expiresAt: artifact.expiresAt,
    daysRemaining: daysRemaining(artifact.expiresAt),
    updatedAt: artifact.updatedAt,
    role,
    shareUrl: artifact.visibility === 'link' && artifact.shareToken ? sharePageUrl(artifact.shareToken) : null,
    viewUrl: viewUrlFor({
      artifactId: artifact.id,
      visibility: asVisibility(artifact.visibility),
      shareToken: artifact.shareToken,
      userId,
    }),
  }
}

async function currentHtml(artifact: ArtifactRow): Promise<string | undefined> {
  if (!artifact.currentVersionId) return undefined
  const version = db
    .select()
    .from(schema.artifactVersions)
    .where(eq(schema.artifactVersions.id, artifact.currentVersionId))
    .get()
  if (!version) return undefined
  const bytes = await storage.readFile(version.storagePath, 'index.html')
  return bytes ? bytes.toString('utf8') : undefined
}

function listVersions(artifactId: string): ArtifactVersion[] {
  return db
    .select()
    .from(schema.artifactVersions)
    .where(eq(schema.artifactVersions.artifactId, artifactId))
    .all()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((row) => ({
      id: row.id,
      artifactId: row.artifactId,
      size: row.size,
      createdBy: row.createdBy,
      createdAt: row.createdAt,
    }))
}

async function toDetail(
  artifact: ArtifactRow,
  role: ArtifactRole,
  userId: string,
  includeHtml: boolean,
): Promise<ArtifactDetail> {
  const detail: ArtifactDetail = {
    ...toSummary(artifact, role, userId),
    currentVersionId: artifact.currentVersionId,
    versions: listVersions(artifact.id),
  }
  if (includeHtml) detail.html = (await currentHtml(artifact)) ?? ''
  return detail
}

function assertFolderOwned(userId: string, folderId: string | null | undefined): void {
  if (folderId == null || folderId === '') return
  const folder = db.select().from(schema.folders).where(eq(schema.folders.id, folderId)).get()
  if (!folder || folder.ownerId !== userId) throw badRequest('Folder not found')
}

function parseRetention(value: number | null | undefined, fallback: number | null): number | null {
  if (value === undefined) return fallback
  if (value === null) return null
  if (!Number.isInteger(value) || value < 1) throw badRequest('retentionDays must be a positive integer or null')
  return value
}

function totalSize(files: StoredFile[]): number {
  return files.reduce((sum, file) => sum + file.data.length, 0)
}

function assertUploadSize(files: StoredFile[]): void {
  const max = getSettings().maxUploadBytes
  if (totalSize(files) > max) throw payloadTooLarge()
}

async function writeVersion(artifactId: string, userId: string, files: StoredFile[]): Promise<string> {
  assertUploadSize(files)
  const versionId = newId()
  const stored = await storage.putVersion(artifactId, versionId, files)
  db.insert(schema.artifactVersions)
    .values({
      id: versionId,
      artifactId,
      storagePath: stored.storagePath,
      size: stored.size,
      createdBy: userId,
      createdAt: nowIso(),
    })
    .run()
  return versionId
}

export function listFolders(user: User, parentId: string | null | undefined): Folder[] {
  const parent = parentId === undefined || parentId === '' ? null : parentId
  if (parent) assertFolderOwned(user.id, parent)
  const rows = db
    .select()
    .from(schema.folders)
    .where(
      parent
        ? and(eq(schema.folders.ownerId, user.id), eq(schema.folders.parentId, parent))
        : and(eq(schema.folders.ownerId, user.id), isNull(schema.folders.parentId)),
    )
    .all()
  return rows
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((row) => ({
      id: row.id,
      ownerId: row.ownerId,
      parentId: row.parentId,
      name: row.name,
      createdAt: row.createdAt,
    }))
}

export function createFolder(user: User, input: { name: string; parentId?: string | null }): Folder {
  const name = input.name.trim()
  if (!name) throw badRequest('Folder name is required')
  const parentId = input.parentId ? input.parentId : null
  assertFolderOwned(user.id, parentId)
  const row = {
    id: newId(),
    ownerId: user.id,
    parentId,
    name,
    createdAt: nowIso(),
  }
  db.insert(schema.folders).values(row).run()
  return row
}

function folderById(user: User, id: string) {
  const row = db.select().from(schema.folders).where(eq(schema.folders.id, id)).get()
  if (!row || row.ownerId !== user.id) throw notFound('Folder not found')
  return row
}

function wouldCycle(folderId: string, newParentId: string | null): boolean {
  let current = newParentId
  while (current) {
    if (current === folderId) return true
    const row = db.select().from(schema.folders).where(eq(schema.folders.id, current)).get()
    current = row?.parentId ?? null
  }
  return false
}

export function updateFolder(
  user: User,
  id: string,
  patch: { name?: string; parentId?: string | null },
): Folder {
  const row = folderById(user, id)
  const name = patch.name !== undefined ? patch.name.trim() : row.name
  if (!name) throw badRequest('Folder name is required')
  const parentId = patch.parentId === undefined ? row.parentId : patch.parentId || null
  if (parentId === id) throw badRequest('A folder cannot be its own parent')
  assertFolderOwned(user.id, parentId)
  if (wouldCycle(id, parentId)) throw badRequest('Cannot move a folder into itself')
  db.update(schema.folders).set({ name, parentId }).where(eq(schema.folders.id, id)).run()
  return { ...row, name, parentId }
}

export function deleteFolder(user: User, id: string): void {
  folderById(user, id)
  const childFolder = db.select().from(schema.folders).where(eq(schema.folders.parentId, id)).get()
  const childArtifact = db.select().from(schema.artifacts).where(eq(schema.artifacts.folderId, id)).get()
  if (childFolder || childArtifact) throw badRequest('Folder is not empty')
  db.delete(schema.folders).where(eq(schema.folders.id, id)).run()
}

export function listArtifacts(
  user: User,
  query: { folderId?: string | null; q?: string; scope?: ArtifactListScope },
): ArtifactSummary[] {
  const scope = query.scope ?? 'mine'
  const q = query.q?.trim()
  const folderFilter = query.folderId

  if (scope === 'shared') {
    const shares = db
      .select()
      .from(schema.artifactShares)
      .where(eq(schema.artifactShares.userId, user.id))
      .all()
    const out: ArtifactSummary[] = []
    for (const share of shares) {
      const artifact = db.select().from(schema.artifacts).where(eq(schema.artifacts.id, share.artifactId)).get()
      if (!artifact) continue
      if (q && !artifact.title.toLowerCase().includes(q.toLowerCase())) continue
      out.push(toSummary(artifact, asShareRole(share.role), user.id))
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  let rows = db.select().from(schema.artifacts).where(eq(schema.artifacts.ownerId, user.id)).all()
  if (folderFilter === '') {
    rows = rows.filter((row) => row.folderId == null)
  } else if (folderFilter) {
    rows = rows.filter((row) => row.folderId === folderFilter)
  }
  if (q) {
    const needle = q.toLowerCase()
    rows = rows.filter((row) => row.title.toLowerCase().includes(needle))
  }
  return rows
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((row) => toSummary(row, 'owner', user.id))
}

export async function createArtifact(
  user: User,
  input: { title: string; html: string; folderId?: string | null; retentionDays?: number | null },
): Promise<ArtifactDetail> {
  const title = input.title.trim()
  if (!title) throw badRequest('Title is required')
  if (typeof input.html !== 'string') throw badRequest('html is required')
  const folderId = input.folderId ? input.folderId : null
  assertFolderOwned(user.id, folderId)
  const settings = getSettings()
  const retentionDays = parseRetention(input.retentionDays, settings.defaultRetentionDays)
  const createdAt = nowIso()
  const artifactId = newId()
  const files: StoredFile[] = [{ path: 'index.html', data: Buffer.from(input.html, 'utf8') }]
  const versionId = await writeVersion(artifactId, user.id, files)
  const row = {
    id: artifactId,
    ownerId: user.id,
    folderId,
    title,
    kind: 'html' as const,
    visibility: 'private' as const,
    retentionDays,
    lastActivityAt: createdAt,
    expiresAt: computeExpiresAt(createdAt, retentionDays),
    currentVersionId: versionId,
    shareToken: null,
    createdAt,
    updatedAt: createdAt,
  }
  db.insert(schema.artifacts).values(row).run()
  return toDetail(row, 'owner', user.id, true)
}

export async function getArtifact(user: User, id: string, countActivity = true): Promise<ArtifactDetail> {
  let artifact = getArtifactRow(id)
  const role = requireRole(user, artifact, ['owner', 'editor', 'viewer'])
  if (countActivity) artifact = touchActivity(artifact)
  return toDetail(artifact, role, user.id, true)
}

export async function updateArtifact(
  user: User,
  id: string,
  patch: {
    title?: string
    folderId?: string | null
    retentionDays?: number | null
    visibility?: ArtifactVisibility
  },
): Promise<ArtifactDetail> {
  let artifact = getArtifactRow(id)
  const role = requireRole(user, artifact, ['owner', 'editor'])
  const next = { ...artifact }

  if (patch.title !== undefined) {
    const title = patch.title.trim()
    if (!title) throw badRequest('Title is required')
    next.title = title
  }

  if (patch.folderId !== undefined) {
    if (role !== 'owner') throw forbidden('Only the owner can move an artifact')
    const folderId = patch.folderId ? patch.folderId : null
    assertFolderOwned(user.id, folderId)
    next.folderId = folderId
  }

  if (patch.retentionDays !== undefined) {
    if (role !== 'owner') throw forbidden('Only the owner can change retention')
    next.retentionDays = parseRetention(patch.retentionDays, artifact.retentionDays)
  }

  if (patch.visibility !== undefined) {
    if (role !== 'owner') throw forbidden('Only the owner can change visibility')
    if (patch.visibility !== 'private' && patch.visibility !== 'link') {
      throw badRequest('visibility must be private or link')
    }
    next.visibility = patch.visibility
    if (patch.visibility === 'link' && !next.shareToken) next.shareToken = newSecret(24)
    if (patch.visibility === 'private') next.shareToken = null
  }

  const at = nowIso()
  next.lastActivityAt = at
  next.updatedAt = at
  next.expiresAt = computeExpiresAt(at, next.retentionDays)

  db.update(schema.artifacts)
    .set({
      title: next.title,
      folderId: next.folderId,
      retentionDays: next.retentionDays,
      visibility: next.visibility,
      shareToken: next.shareToken,
      lastActivityAt: next.lastActivityAt,
      expiresAt: next.expiresAt,
      updatedAt: next.updatedAt,
    })
    .where(eq(schema.artifacts.id, id))
    .run()

  return toDetail(next, role, user.id, true)
}

export async function putArtifactContent(user: User, id: string, files: StoredFile[]): Promise<ArtifactDetail> {
  let artifact = getArtifactRow(id)
  const role = requireRole(user, artifact, ['owner', 'editor'])
  if (!files.some((file) => file.path === 'index.html')) {
    throw badRequest('Content must include index.html')
  }
  const versionId = await writeVersion(id, user.id, files)
  const at = nowIso()
  db.update(schema.artifacts)
    .set({
      currentVersionId: versionId,
      lastActivityAt: at,
      expiresAt: computeExpiresAt(at, artifact.retentionDays),
      updatedAt: at,
    })
    .where(eq(schema.artifacts.id, id))
    .run()
  artifact = getArtifactRow(id)
  return toDetail(artifact, role, user.id, true)
}

export async function getArtifactHtml(user: User, id: string): Promise<string> {
  let artifact = getArtifactRow(id)
  requireRole(user, artifact, ['owner', 'editor', 'viewer'])
  artifact = touchActivity(artifact)
  return (await currentHtml(artifact)) ?? ''
}

export async function getArtifactMarkdown(user: User, id: string): Promise<{ title: string; markdown: string }> {
  let artifact = getArtifactRow(id)
  requireRole(user, artifact, ['owner', 'editor', 'viewer'])
  artifact = touchActivity(artifact)
  return { title: artifact.title, markdown: htmlToMarkdown((await currentHtml(artifact)) ?? '') }
}

export async function publicShareMarkdown(shareToken: string): Promise<{ title: string; markdown: string }> {
  let artifact = artifactByShareToken(shareToken)
  if (!artifact) throw notFound('Share link not found')
  artifact = touchActivity(artifact)
  return { title: artifact.title, markdown: htmlToMarkdown((await currentHtml(artifact)) ?? '') }
}

export function listArtifactVersions(user: User, id: string): ArtifactVersion[] {
  const artifact = getArtifactRow(id)
  requireRole(user, artifact, ['owner', 'editor', 'viewer'])
  return listVersions(id)
}

export async function deleteArtifact(user: User, id: string): Promise<void> {
  const artifact = getArtifactRow(id)
  requireRole(user, artifact, ['owner'])
  db.delete(schema.artifactShares).where(eq(schema.artifactShares.artifactId, id)).run()
  db.delete(schema.artifactVersions).where(eq(schema.artifactVersions.artifactId, id)).run()
  db.delete(schema.artifacts).where(eq(schema.artifacts.id, id)).run()
  await storage.deleteArtifact(id)
}

export async function extendArtifact(
  user: User,
  id: string,
  days?: number,
): Promise<ArtifactDetail> {
  let artifact = getArtifactRow(id)
  const role = requireRole(user, artifact, ['owner', 'editor'])
  if (days !== undefined && role === 'owner') {
    artifact = { ...artifact, retentionDays: parseRetention(days, artifact.retentionDays) }
    db.update(schema.artifacts)
      .set({ retentionDays: artifact.retentionDays })
      .where(eq(schema.artifacts.id, id))
      .run()
  }
  artifact = touchActivity(getArtifactRow(id))
  return toDetail(artifact, role, user.id, false)
}

export async function transferArtifact(user: User, id: string, email: string): Promise<ArtifactDetail> {
  const artifact = getArtifactRow(id)
  requireRole(user, artifact, ['owner'])
  const target = findUserByEmail(email)
  if (!target) throw badRequest('No user with that email')
  if (target.id === user.id) throw badRequest('You already own this artifact')
  db.delete(schema.artifactShares)
    .where(and(eq(schema.artifactShares.artifactId, id), eq(schema.artifactShares.userId, target.id)))
    .run()
  const at = nowIso()
  db.update(schema.artifacts)
    .set({
      ownerId: target.id,
      folderId: null,
      lastActivityAt: at,
      expiresAt: computeExpiresAt(at, artifact.retentionDays),
      updatedAt: at,
    })
    .where(eq(schema.artifacts.id, id))
    .run()
  return toDetail(getArtifactRow(id), 'owner', target.id, false)
}

export function listShares(user: User, id: string): { shares: ArtifactShare[]; linkUrl: string | null } {
  const artifact = getArtifactRow(id)
  requireRole(user, artifact, ['owner'])
  const shares = db
    .select({
      share: schema.artifactShares,
      user: schema.users,
    })
    .from(schema.artifactShares)
    .innerJoin(schema.users, eq(schema.artifactShares.userId, schema.users.id))
    .where(eq(schema.artifactShares.artifactId, id))
    .all()
    .map((row) => ({
      id: row.share.id,
      artifactId: row.share.artifactId,
      userId: row.share.userId,
      email: row.user.email,
      role: asShareRole(row.share.role),
      createdAt: row.share.createdAt,
    }))
  return {
    shares,
    linkUrl: artifact.visibility === 'link' && artifact.shareToken ? sharePageUrl(artifact.shareToken) : null,
  }
}

export function addShare(user: User, id: string, email: string, role: ShareRole): ArtifactShare {
  const artifact = getArtifactRow(id)
  requireRole(user, artifact, ['owner'])
  if (role !== 'viewer' && role !== 'editor') throw badRequest('role must be viewer or editor')
  const target = findUserByEmail(email)
  if (!target) throw badRequest('No user with that email')
  if (target.id === user.id) throw badRequest('You already own this artifact')
  const existing = db
    .select()
    .from(schema.artifactShares)
    .where(and(eq(schema.artifactShares.artifactId, id), eq(schema.artifactShares.userId, target.id)))
    .get()
  const at = nowIso()
  if (existing) {
    db.update(schema.artifactShares).set({ role }).where(eq(schema.artifactShares.id, existing.id)).run()
    touchActivity(artifact, at)
    return {
      id: existing.id,
      artifactId: id,
      userId: target.id,
      email: target.email,
      role,
      createdAt: existing.createdAt,
    }
  }
  const share = {
    id: newId(),
    artifactId: id,
    userId: target.id,
    role,
    createdAt: at,
  }
  db.insert(schema.artifactShares).values(share).run()
  touchActivity(artifact, at)
  return { ...share, email: target.email }
}

export function removeShare(user: User, id: string, shareId: string): void {
  const artifact = getArtifactRow(id)
  requireRole(user, artifact, ['owner'])
  const share = db
    .select()
    .from(schema.artifactShares)
    .where(and(eq(schema.artifactShares.id, shareId), eq(schema.artifactShares.artifactId, id)))
    .get()
  if (!share) throw notFound('Share not found')
  db.delete(schema.artifactShares).where(eq(schema.artifactShares.id, shareId)).run()
  touchActivity(artifact)
}

export function enableLink(user: User, id: string): { shareToken: string; url: string } {
  const artifact = getArtifactRow(id)
  requireRole(user, artifact, ['owner'])
  const shareToken = artifact.shareToken || newSecret(24)
  const at = nowIso()
  db.update(schema.artifacts)
    .set({
      visibility: 'link',
      shareToken,
      lastActivityAt: at,
      expiresAt: computeExpiresAt(at, artifact.retentionDays),
      updatedAt: at,
    })
    .where(eq(schema.artifacts.id, id))
    .run()
  return { shareToken, url: sharePageUrl(shareToken) }
}

export function disableLink(user: User, id: string): void {
  const artifact = getArtifactRow(id)
  requireRole(user, artifact, ['owner'])
  const at = nowIso()
  db.update(schema.artifacts)
    .set({
      visibility: 'private',
      shareToken: null,
      lastActivityAt: at,
      expiresAt: computeExpiresAt(at, artifact.retentionDays),
      updatedAt: at,
    })
    .where(eq(schema.artifacts.id, id))
    .run()
}

export function artifactByShareToken(shareToken: string): ArtifactRow | null {
  const row = db.select().from(schema.artifacts).where(eq(schema.artifacts.shareToken, shareToken)).get()
  if (!row || row.visibility !== 'link') return null
  return row
}

export async function publicShareDetail(shareToken: string): Promise<ArtifactDetail> {
  let artifact = artifactByShareToken(shareToken)
  if (!artifact) throw notFound('Share link not found')
  artifact = touchActivity(artifact)
  return {
    ...toSummary(artifact, 'viewer'),
    currentVersionId: artifact.currentVersionId,
    html: (await currentHtml(artifact)) ?? '',
    viewUrl: viewUrlFor({
      artifactId: artifact.id,
      visibility: 'link',
      shareToken,
    }),
  }
}

export async function readHostedFile(
  artifact: ArtifactRow,
  relativePath: string,
): Promise<{ bytes: Buffer; path: string } | null> {
  if (!artifact.currentVersionId) return null
  const version = db
    .select()
    .from(schema.artifactVersions)
    .where(eq(schema.artifactVersions.id, artifact.currentVersionId))
    .get()
  if (!version) return null
  const path = !relativePath || relativePath.endsWith('/') ? 'index.html' : relativePath
  const bytes = await storage.readFile(version.storagePath, path)
  if (!bytes) return null
  return { bytes, path }
}

export async function sweepExpired(): Promise<number> {
  const now = nowIso()
  const expired = db
    .select()
    .from(schema.artifacts)
    .all()
    .filter((row) => row.expiresAt != null && row.expiresAt <= now)
  for (const artifact of expired) {
    db.delete(schema.artifactShares).where(eq(schema.artifactShares.artifactId, artifact.id)).run()
    db.delete(schema.artifactVersions).where(eq(schema.artifactVersions.artifactId, artifact.id)).run()
    db.delete(schema.artifacts).where(eq(schema.artifacts.id, artifact.id)).run()
    await storage.deleteArtifact(artifact.id)
  }
  return expired.length
}

export function parseHtmlUpload(html: string): StoredFile[] {
  return [{ path: 'index.html', data: Buffer.from(html, 'utf8') }]
}

export function sanitizeAssetPath(name: string): string {
  const cleaned = name.replaceAll('\\', '/').replace(/^\/+/, '')
  const parts = cleaned.split('/').filter((part) => part && part !== '.' && part !== '..')
  if (parts.length === 0) throw badRequest('Invalid asset path')
  return parts.join('/')
}
