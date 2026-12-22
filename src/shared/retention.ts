const DAY_MS = 24 * 60 * 60 * 1000

export function computeExpiresAt(
  lastActivityAt: string | Date,
  retentionDays: number | null,
): string | null {
  if (retentionDays == null) return null
  const start = lastActivityAt instanceof Date ? lastActivityAt : new Date(lastActivityAt)
  return new Date(start.getTime() + retentionDays * DAY_MS).toISOString()
}

export function daysRemaining(expiresAt: string | Date | null | undefined): number | null {
  if (expiresAt == null) return null
  const end = expiresAt instanceof Date ? expiresAt : new Date(expiresAt)
  const ms = end.getTime() - Date.now()
  if (Number.isNaN(ms)) return null
  if (ms <= 0) return 0
  return Math.ceil(ms / DAY_MS)
}
