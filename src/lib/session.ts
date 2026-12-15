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

/** The logged-in user for this request (Payload HTTP-only cookie), or null. Cached per request. */
export const getSessionUser = cache(async (): Promise<User | null> => {
  const payload = await getPayload({ config })
  return getUserFromHeaders(payload, await getHeaders())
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
