import { cache } from 'react'
import { getPayload } from 'payload'
import config from '@payload-config'
import { headers as getHeaders } from 'next/headers'

import type { User } from '@/payload-types'
import { getUserFromHeaders } from './getUserFromHeaders'
import { authHeaders } from './authHeaders'

/** The logged-in user for this request (Payload HTTP-only cookie), or null. Cached per request. */
export const getSessionUser = cache(async (): Promise<User | null> => {
  const payload = await getPayload({ config })
  return getUserFromHeaders(payload, authHeaders(await getHeaders()))
})
