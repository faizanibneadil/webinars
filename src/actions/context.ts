import config from '@payload-config'
import { headers as getHeaders } from 'next/headers'
import {
  APIError,
  createPayloadRequest,
  getPayload,
  logError,
  ValidationError,
  type Payload,
  type PayloadRequest,
} from 'payload'

import { type ActionError, type ActionResult, type FieldErrors, fail } from '@/lib/actionResult'
import type { User } from '@/payload-types'
import { getUserFromHeaders } from '@/utilities/getUserFromHeaders'
import { authHeaders } from '@/utilities/authHeaders'

// Shared by the server actions in this folder (not an action file itself: no 'use server').

/**
 * A Payload request for the person calling the action: their user from the cookie (or
 * null), and the real URL and headers of the action request, so hooks see what a REST call
 * would show them (e.g. getPublicUrl uses req.url). One request per action call, so the
 * user's access scope is built once even when the action runs several operations.
 */
export const actionRequest = async (): Promise<PayloadRequest> => {
  const payload = await getPayload({ config })
  const headers = authHeaders(await getHeaders())
  const user = await getUserFromHeaders(payload, headers)
  const host = headers.get('x-forwarded-host')?.split(',')[0].trim() || headers.get('host')
  const proto =
    headers.get('x-forwarded-proto')?.split(',')[0].trim() ||
    (process.env.NODE_ENV === 'production' ? 'https' : 'http')
  return createPayloadRequest({
    payload,
    user: user as User | null,
    req: { headers, ...(host ? { url: `${proto}://${host}/` } : {}) },
  })
}

/** 401 when nobody is logged in */
export const LOGIN_REQUIRED = fail(401, 'Please log in.')

/**
 * Any thrown error as an action result, with the message the REST API would show:
 * Payload validation errors keep their per-field messages (`fields`, like the old
 * `api()` helper read them), access errors keep their 403/404 text, and anything
 * unexpected is logged and answered with Payload's generic text.
 */
export const toActionError = (payload: Payload, err: unknown): ActionError => {
  const e = err as {
    name?: string
    message?: string
    status?: number
    isPublic?: boolean
    data?: { errors?: { path?: string; message?: string }[] }
  }
  const isPayloadError =
    err instanceof ValidationError ||
    err instanceof APIError ||
    (typeof err === 'object' && err !== null && 'isOperational' in err)
  const status = (isPayloadError && Number(e.status)) || 500
  const isPublic =
    Boolean(payload.config.debug) ||
    e.isPublic === true ||
    (e.isPublic !== false && isPayloadError && status !== 500)
  if (status >= 500) logError({ err, payload })
  if (!isPublic) return fail(500, 'Something went wrong.')

  const fields: FieldErrors = {}
  for (const f of e.data?.errors ?? []) {
    if (f?.path && f.message && !fields[f.path]) fields[f.path] = f.message
  }
  return fail(status, e.message || `Something went wrong (error ${status}).`, {
    ...(Object.keys(fields).length ? { fields } : {}),
  })
}

/**
 * Runs an action body with the caller's request and turns every thrown error into a
 * result, so nothing is ever thrown to the browser. `requireUser` (default) answers 401
 * before the body runs when nobody is logged in.
 */
export const runAction = async <T>(
  body: (req: PayloadRequest & { user: User }) => Promise<ActionResult<T>>,
  opts: { requireUser?: boolean } = {},
): Promise<ActionResult<T>> => {
  let req: PayloadRequest
  try {
    req = await actionRequest()
  } catch (err) {
    console.error(err)
    return fail(500, 'Something went wrong.')
  }
  if (opts.requireUser !== false && !req.user) return LOGIN_REQUIRED
  try {
    return await body(req as PayloadRequest & { user: User })
  } catch (err) {
    return toActionError(req.payload, err)
  }
}

/** A positive whole-number id, or null */
export const validId = (value: unknown): number | null => {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : null
}
