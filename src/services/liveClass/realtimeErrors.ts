import type { PayloadRequest } from 'payload'

import { RealtimeBusyError, RealtimeError } from '@/lib/realtimekit/api/errors'
import { fail } from '@/lib/actionResult'
import type { ActionResult } from '@/lib/actionResult'

export const NOT_CONFIGURED = 'Live classes are not set up yet. Please contact the admin.'

/** RealtimeKit errors as results (the same answers the REST API gave). Others: null. */
export const realtimeErrorResult = (req: PayloadRequest, err: unknown) => {
  if (err instanceof RealtimeBusyError) {
    // RealtimeKit's account-wide rate limit: tell the client to try again shortly
    req.payload.logger.warn({ err: err.message, msg: 'RealtimeKit busy (429)' })
    return fail(503, 'The live class service is busy. Please try again in a few seconds.', {
      code: 'realtime_busy',
      retryAfter: err.retryAfter,
    })
  }
  if (err instanceof RealtimeError) {
    req.payload.logger.error({ err: err.message, msg: 'RealtimeKit request failed' })
    const notConfigured = err.name === 'RealtimeNotConfiguredError'
    return fail(
      notConfigured ? 503 : 502,
      notConfigured ? err.message : 'Live class service error. Please try again.',
      { code: notConfigured ? 'realtime_not_configured' : 'realtime_error' },
    )
  }
  return null
}

export const withRealtimeErrors = async <T>(
  req: PayloadRequest,
  fn: () => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> => {
  try {
    return await fn()
  } catch (err) {
    const result = realtimeErrorResult(req, err)
    if (result) return result
    throw err
  }
}
