import type { Context } from 'hono'
import { HttpError } from './errors.js'

export async function readJson<T>(c: Context): Promise<T> {
  try {
    return (await c.req.json()) as T
  } catch {
    throw new HttpError(400, 'Request body must be JSON')
  }
}

export function jsonError(c: Context, error: unknown) {
  if (error instanceof HttpError) {
    return c.json({ error: error.message }, error.status as 400)
  }
  console.error(error)
  return c.json({ error: 'Internal server error' }, 500)
}
