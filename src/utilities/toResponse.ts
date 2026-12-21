import type { ActionResult } from '@/lib/actionResult'

/**
 * A shared server function's result as a REST answer: the data (200), or
 * `{ error, code?, retryAfter?, ...details }` with the result's status.
 */
export const toResponse = <T>(result: ActionResult<T>, headers?: HeadersInit): Response => {
  if (result.ok === true) return Response.json(result.data, { headers })
  const { error, status = 500, code, retryAfter, details, fields } = result
  const body = {
    error,
    ...(code ? { code } : {}),
    ...(retryAfter !== undefined ? { retryAfter } : {}),
    ...(fields ? { fields } : {}),
    ...details,
  }
  return Response.json(body, {
    status,
    headers: retryAfter !== undefined ? { 'Retry-After': String(retryAfter) } : undefined,
  })
}
