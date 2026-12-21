'use client'

import { unstable_isUnrecognizedActionError } from 'next/navigation'

import { type ActionResult, ApiError, NETWORK_ERROR, STALE_APP_ERROR } from '@/lib/actionResult'

export { ApiError, type FieldErrors } from '@/lib/actionResult'

/**
 * Browser: await a server action and return its data, or throw an ApiError with the
 * server's message, status, code and field errors. A failed request (offline) becomes
 * status 0; an action this page's build knows but the server no longer has (a deploy since
 * the page loaded) becomes code 'stale_app'.
 */
export async function unwrap<T>(call: Promise<ActionResult<T>>): Promise<T> {
  let res: ActionResult<T>
  try {
    res = await call
  } catch (err) {
    if (unstable_isUnrecognizedActionError(err))
      throw new ApiError(STALE_APP_ERROR, 0, {}, 'stale_app')
    throw new ApiError(NETWORK_ERROR, 0)
  }
  if (!res || typeof res !== 'object') throw new ApiError(NETWORK_ERROR, 0)
  if (res.ok === true) return res.data
  throw new ApiError(
    res.error || `Something went wrong (error ${res.status ?? 500}).`,
    res.status ?? 500,
    res.fields ?? {},
    res.code,
    res.retryAfter,
  )
}
