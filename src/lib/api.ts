/** Small client-side helpers for Payload's REST API (same origin, HTTP-only cookie). */

export type FieldErrors = Record<string, string>

export class ApiError extends Error {
  status: number
  fields: FieldErrors
  /** Machine-readable code from custom endpoints, e.g. 'realtime_not_configured' */
  code?: string
  constructor(message: string, status: number, fields: FieldErrors = {}, code?: string) {
    super(message)
    this.status = status
    this.fields = fields
    this.code = code
  }
}

type PayloadErrorBody = {
  errors?: { message?: string; data?: { errors?: { path?: string; message?: string }[] } }[]
  message?: string
  /** Custom endpoints (live classes) answer { error, code } */
  error?: string
  code?: string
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
    data.errors?.[0]?.message ||
    data.error ||
    data.message ||
    `Something went wrong (error ${res.status}).`
  throw new ApiError(message, res.status, fields, data.code)
}

/** Upload an image to the media collection (public, for thumbnails). Returns the new media doc. */
export async function uploadImage(file: File, alt: string): Promise<{ id: number; url?: string }> {
  const form = new FormData()
  form.append('file', file)
  form.append('_payload', JSON.stringify({ alt: alt || file.name, isPublic: true }))
  let res: Response
  try {
    res = await fetch('/api/media', { method: 'POST', credentials: 'include', body: form })
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0)
  }
  const data = (await res.json().catch(() => ({}))) as PayloadErrorBody & {
    doc?: { id: number; url?: string }
  }
  if (res.ok && data.doc) return data.doc
  throw new ApiError(
    data.errors?.[0]?.message || data.message || `Upload failed (error ${res.status}).`,
    res.status,
  )
}
