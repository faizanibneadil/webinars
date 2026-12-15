import config from '@payload-config'
import { createPayloadRequest, getPayload, type PayloadRequest } from 'payload'
import { cache } from 'react'

import type { User } from '@/payload-types'

// One Payload request object per page render. Every Local API call of the layout and the
// page passes it (`req`), so the user's access scope and Payload's data loader are built
// once per page view instead of once per query.

const pinned = new WeakMap<object, PayloadRequest>()

const requestFor = cache(async (user: User | null): Promise<PayloadRequest> =>
  createPayloadRequest({ payload: await getPayload({ config }), user }),
)

/**
 * The shared request for this user in the current render (React `cache`: one per server
 * request). Outside React rendering (tests, scripts) every call gets a new one unless one
 * was pinned with `shareRequest`.
 */
export const getRequest = async (user: User | null): Promise<PayloadRequest> =>
  (user && pinned.get(user)) || requestFor(user)

/**
 * Makes later `getRequest(user)` calls for this exact user object return `req`. For code
 * that runs outside a React render (tests, scripts) and wants several helper calls to share
 * one request, like a page render does.
 */
export const shareRequest = (user: User, req: PayloadRequest) => {
  pinned.set(user, req)
}

/** A fresh request for this user, shared by later getRequest(user) calls (see above). */
export const startRequest = async (user: User): Promise<PayloadRequest> => {
  const req = await createPayloadRequest({ payload: await getPayload({ config }), user })
  shareRequest(user, req)
  return req
}
