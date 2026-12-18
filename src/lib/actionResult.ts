/**
 * Results of server actions and the shared server functions behind them (src/actions,
 * src/realtime/service.ts, src/services). Plain serializable objects: server actions never
 * throw to the browser, they answer `{ ok: false, error }` instead.
 *
 * This file is shared by server and browser code: no server-only or client-only imports
 * here. The browser helper `unwrap` lives in ./unwrap.ts.
 */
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
