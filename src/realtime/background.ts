import { getCloudflareContext } from '@opennextjs/cloudflare'
import type { Payload } from 'payload'

/** The Worker's `ctx.waitUntil`, or null outside a Worker request (tests, scripts). */
const getWaitUntil = (): ((p: Promise<unknown>) => void) | null => {
  try {
    const ctx = getCloudflareContext().ctx as { waitUntil?: (p: Promise<unknown>) => void }
    return typeof ctx?.waitUntil === 'function' ? ctx.waitUntil.bind(ctx) : null
  } catch {
    return null
  }
}

/** True when work can keep running after the response (inside a Worker request). */
export const canRunInBackground = () => getWaitUntil() !== null

/**
 * Runs slow work after the response is sent (Workers `waitUntil`, up to ~30 s).
 * Outside a Worker (tests, scripts) the work runs inline before returning.
 * Errors are logged, never thrown.
 */
export const runInBackground = async (
  payload: Payload,
  label: string,
  task: () => Promise<unknown>,
): Promise<'background' | 'inline'> => {
  const promise = task().catch((err) =>
    payload.logger.error({ err: String(err), msg: `Background task failed: ${label}` }),
  )
  const waitUntil = getWaitUntil()
  if (waitUntil) {
    waitUntil(promise)
    return 'background'
  }
  await promise
  return 'inline'
}
