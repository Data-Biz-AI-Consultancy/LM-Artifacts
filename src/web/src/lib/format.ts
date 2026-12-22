export function formatDate(value?: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function formatDaysRemaining(days?: number | null, retentionDays?: number | null): string {
  if (retentionDays == null && (days == null || days < 0)) return 'Never'
  if (days == null) return retentionDays == null ? 'Never' : '—'
  if (days < 0) return 'Never'
  if (days === 0) return 'Expires today'
  if (days === 1) return '1 day left'
  return `${days} days left`
}

export function formatRetention(days?: number | null): string {
  if (days == null) return 'Never'
  if (days === 1) return '1 day'
  return `${days} days`
}

export function errorMessage(error: unknown, fallback = 'Something went wrong.'): string {
  if (error instanceof Error && error.message) return error.message
  return fallback
}

export function canEdit(role?: string | null): boolean {
  return role === 'owner' || role === 'editor' || role == null
}

export function isOwner(role?: string | null): boolean {
  return role === 'owner' || role == null
}

export function canManage(role?: string | null): boolean {
  return isOwner(role)
}
