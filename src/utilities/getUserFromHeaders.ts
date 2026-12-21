import { executeAuthStrategies, type Payload } from 'payload'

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
