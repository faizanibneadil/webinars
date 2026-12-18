import config from '@payload-config'
import { headers as getHeaders } from 'next/headers'
import { redirect } from 'next/navigation'
import { executeAuthStrategies, getPayload, type Payload } from 'payload'
import { cache } from 'react'

import type { User } from '@/payload-types'

/**
 * The user behind these request headers (Payload cookie or `Authorization: JWT`), or null.
 * Only runs the auth strategies (1-2 queries). `payload.auth()` would also work out every
 * permission of every collection and field, which the pages never use.
 */
export const getUserFromHeaders = async (
  payload: Payload,
  headers: Headers,
): Promise<User | null> => {
  const { user } = await executeAuthStrategies({ headers, payload, canSetHeaders: false })
  return (user as User | null) ?? null
}

/**
 * The request headers for Payload's auth, from Next's `headers()`. A same-origin `Origin`
 * header is left out: server action requests (POST to the page URL) send one, and Payload
 * only accepts the login cookie when that Origin is in its CSRF list, which a Preview's
 * workers.dev URL or a local dev port can't be in. Without it Payload checks Sec-Fetch-Site
 * (same-origin) instead. Next itself refuses server actions whose Origin doesn't match the
 * host, and a cross-site Origin is kept, so Payload still refuses those.
 */
export const authHeaders = (incoming: Headers): Headers => {
  const origin = incoming.get('origin')
  if (!origin) return incoming
  const host = (incoming.get('x-forwarded-host') || incoming.get('host'))?.split(',')[0].trim()
  let originHost: string | null = null
  try {
    originHost = new URL(origin).host
  } catch {
    return incoming
  }
  if (!host || originHost !== host) return incoming
  const headers = new Headers(incoming)
  headers.delete('origin')
  return headers
}

/** The logged-in user for this request (Payload HTTP-only cookie), or null. Cached per request. */
export const getSessionUser = cache(async (): Promise<User | null> => {
  const payload = await getPayload({ config })
  return getUserFromHeaders(payload, authHeaders(await getHeaders()))
})

/** Where a user lands after login. */
export const homePathFor = (user: Pick<User, 'role'>): string => {
  if (user.role === 'admin') return '/manage'
  if (user.role === 'teacher') return '/teacher'
  return '/student'
}

/** Use in server pages that need a login. Redirects to /login?next=<path> otherwise. */
export const requireUser = async (path: string): Promise<User> => {
  const user = await getSessionUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(path)}`)
  return user
}

/** Only allow same-site relative paths as a post-login target. */
export const safeNext = (next: unknown): string | null => {
  if (typeof next !== 'string') return null
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return null
  return next
}
