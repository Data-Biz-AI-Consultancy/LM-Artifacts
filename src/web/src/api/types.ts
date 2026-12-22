export type User = {
  id: string
  email: string
  name?: string | null
}

export type MeSettings = {
  defaultRetentionDays: number | null
  allowSignup: boolean
}

export type MeResponse = {
  user: User
  settings: MeSettings
}

export type Folder = {
  id: string
  name: string
  parentId?: string | null
  createdAt?: string
  updatedAt?: string
}

export type ArtifactRole = 'owner' | 'editor' | 'viewer' | string

export type Artifact = {
  id: string
  title: string
  folderId?: string | null
  ownerId?: string
  ownerEmail?: string
  visibility?: string
  retentionDays?: number | null
  lastActivityAt?: string | null
  expiresAt?: string | null
  daysRemaining?: number | null
  updatedAt?: string | null
  role?: ArtifactRole
  shareUrl?: string | null
  viewUrl?: string | null
  html?: string
  currentVersionId?: string | null
  versions?: ArtifactVersion[]
}

export type ArtifactVersion = {
  id: string
  artifactId?: string
  version?: number
  createdAt?: string
  createdBy?: string
  title?: string
  size?: number
}

export type ShareRole = 'viewer' | 'editor'

export type ArtifactShare = {
  id: string
  email: string
  role: ShareRole | string
  createdAt?: string
}

export type ApiTokenRecord = {
  id: string
  name?: string | null
  prefix?: string | null
  createdAt?: string
  lastUsedAt?: string | null
}

export type CreateTokenResponse = {
  token: string
  record: ApiTokenRecord
}

export type CreateLinkResponse = {
  shareToken: string
  url: string
}

export type ListArtifactsQuery = {
  folderId?: string | null
  q?: string
  scope?: 'mine' | 'shared'
}
