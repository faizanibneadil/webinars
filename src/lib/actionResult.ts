/**
 * Results of server actions and the shared server functions behind them (src/actions,
 * src/realtime/service.ts, src/services). Plain serializable objects: server actions never
 * throw to the browser, they answer `{ ok: false, error }` instead.
 *
 * This file is shared by server and browser code: no server-only imports here.
 */
import { unstable_isUnrecognizedActionError } from 'next/navigation'

export type FieldErrors = Record<string, string>

export type ActionError = {
  ok: false
  /** Text for the person (Payload's message, or ours) */
  error: string
  /** The HTTP status the REST API answers for the same failure */
  status?: number
  /** Machine-readable code, e.g. 'realtime_not_configured', 'not_started' */
  code?: string
  /** Per-field validation messages (Payload ValidationError), keyed by field path */
  fields?: FieldErrors
  /** Seconds to wait before trying again (code 'realtime_busy') */
  retryAfter?: number
  /** Extra data the REST API sends with this error (e.g. `webinar` for 'not_started') */
  details?: Record<string, unknown>
}

export type ActionResult<T = null> = { ok: true; data: T } | ActionError

export const ok = <T>(data: T): { ok: true; data: T } => ({ ok: true, data })

export const fail = (
  status: number,
  error: string,
  extra: Omit<ActionError, 'ok' | 'error' | 'status'> = {},
): ActionError => ({ ok: false, error, status, ...extra })

/** Thrown in the browser by `unwrap` for a failed action, so components can catch it. */
export class ApiError extends Error {
  status: number
  fields: FieldErrors
  code?: string
  retryAfter?: number
  constructor(
    message: string,
    status: number,
    fields: FieldErrors = {},
    code?: string,
    retryAfter?: number,
  ) {
    super(message)
    this.status = status
    this.fields = fields
    this.code = code
    this.retryAfter = retryAfter
  }
}

export const NETWORK_ERROR = 'Could not reach the server. Check your connection and try again.'
export const STALE_APP_ERROR = 'The app was updated. Reload the page to continue.'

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
