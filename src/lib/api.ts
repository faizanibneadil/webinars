/** Small client-side helpers for Payload's REST API (same origin, HTTP-only cookie). */

export type FieldErrors = Record<string, string>

export class ApiError extends Error {
  status: number
  fields: FieldErrors
  constructor(message: string, status: number, fields: FieldErrors = {}) {
    super(message)
    this.status = status
    this.fields = fields
  }
}

type PayloadErrorBody = {
  errors?: { message?: string; data?: { errors?: { path?: string; message?: string }[] } }[]
  message?: string
}

/** fetch JSON from /api, sending the auth cookie. Throws ApiError with Payload's messages. */
export async function api<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, {
      method: init.method ?? 'GET',
      credentials: 'include',
      headers: init.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    })
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0)
  }

  const data = (await res.json().catch(() => ({}))) as PayloadErrorBody & T
  if (res.ok) return data

  const fields: FieldErrors = {}
  for (const err of data.errors ?? []) {
    for (const f of err.data?.errors ?? []) {
      if (f.path && f.message && !fields[f.path]) fields[f.path] = f.message
    }
  }
  const message =
    data.errors?.[0]?.message || data.message || `Something went wrong (error ${res.status}).`
  throw new ApiError(message, res.status, fields)
}
