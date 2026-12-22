export type UserRole = 'user' | 'admin'
export type ArtifactKind = 'html'
export type ArtifactVisibility = 'private' | 'link'
export type ShareRole = 'viewer' | 'editor'
export type ArtifactRole = 'owner' | 'editor' | 'viewer'
export type ArtifactListScope = 'mine' | 'shared'

export type User = {
  id: string
  email: string
  name: string
  role: UserRole
  createdAt: string
}

export type InstanceSettings = {
  defaultRetentionDays: number
  allowSignup: boolean
  maxUploadBytes: number
}

export type MeSettings = {
  defaultRetentionDays: number
  allowSignup: boolean
}

export type ApiTokenRecord = {
  id: string
  name: string
  prefix: string
  lastUsedAt: string | null
  createdAt: string
}

export type Folder = {
  id: string
  ownerId: string
  parentId: string | null
  name: string
  createdAt: string
}

export type ArtifactSummary = {
  id: string
  title: string
  folderId: string | null
  ownerId: string
  ownerEmail: string
  visibility: ArtifactVisibility
  retentionDays: number | null
  lastActivityAt: string
  expiresAt: string | null
  daysRemaining: number | null
  updatedAt: string
  role: ArtifactRole
  shareUrl: string | null
  viewUrl: string
}

export type ArtifactVersion = {
  id: string
  artifactId: string
  size: number
  createdBy: string
  createdAt: string
}

export type ArtifactDetail = ArtifactSummary & {
  currentVersionId: string | null
  versions?: ArtifactVersion[]
  html?: string
}

export type ArtifactShare = {
  id: string
  artifactId: string
  userId: string
  email: string
  role: ShareRole
  createdAt: string
}

export type ApiErrorBody = {
  error: string
}
