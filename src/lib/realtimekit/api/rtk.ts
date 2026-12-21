import { RealtimeBusyError, RealtimeError, RealtimeNotConfiguredError } from './errors'

// Small server-only client for the Cloudflare RealtimeKit REST API.
// Docs: https://developers.cloudflare.com/realtime/realtimekit/
//
// Settings come from Worker secrets / env vars (see README "RealtimeKit"):
//   REALTIMEKIT_ACCOUNT_ID   Cloudflare account id (falls back to CLOUDFLARE_ACCOUNT_ID)
//   REALTIMEKIT_APP_ID       RealtimeKit app id
//   REALTIMEKIT_API_TOKEN    Cloudflare API token with the "Realtime" (or "Realtime Admin") permission
// When any of them is missing, `isRealtimeConfigured()` is false and callers degrade gracefully.

export type RealtimeSettings = { accountId: string; appId: string; apiToken: string }

export const getRealtimeSettings = (): RealtimeSettings | null => {
  // Trim: secrets pasted into GitHub often carry a newline or a "Bearer " prefix
  const accountId = (
    process.env.REALTIMEKIT_ACCOUNT_ID ||
    process.env.CLOUDFLARE_ACCOUNT_ID ||
    ''
  ).trim()
  const appId = (process.env.REALTIMEKIT_APP_ID || '').trim()
  const apiToken = (process.env.REALTIMEKIT_API_TOKEN || '').trim().replace(/^Bearer\s+/i, '')
  if (!accountId || !appId || !apiToken) return null
  return { accountId, appId, apiToken }
}

export const isRealtimeConfigured = () => getRealtimeSettings() !== null

type ApiResult<T> = { success?: boolean; data?: T; error?: { message?: string } | string }

/**
 * Retries on 429: RealtimeKit allows 3,500 API requests per 5 minutes for the whole account,
 * so a join wave or a reconnect storm can hit it. Bounded so a request never hangs for long.
 * Exported so tests can shorten the waits.
 */
export const retryPolicy = {
  /** Attempts in total (first try included) */
  attempts: 3,
  /** First wait; doubles each time, plus up to 50% jitter */
  baseMs: 400,
  /** Longest single wait */
  maxWaitMs: 1500,
  /** Total time budget for all waits */
  budgetMs: 3500,
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Retry-After header in ms (seconds or an HTTP date), or null. */
const retryAfterMs = (res: Response): number | null => {
  const value = res.headers.get('retry-after')
  if (!value) return null
  const secs = Number(value)
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000)
  const at = Date.parse(value)
  return Number.isNaN(at) ? null : Math.max(0, at - Date.now())
}

/** Calls `/accounts/:account/realtime/kit/:app<path>` and returns `data`. */
export const rtk = async <T = any>(
  path: string,
  init: { method?: string; body?: unknown; query?: Record<string, string | number> } = {},
): Promise<T> => {
  const settings = getRealtimeSettings()
  if (!settings) throw new RealtimeNotConfiguredError()
  const url = new URL(
    `https://api.cloudflare.com/client/v4/accounts/${settings.accountId}/realtime/kit/${settings.appId}${path}`,
  )
  for (const [k, v] of Object.entries(init.query ?? {})) url.searchParams.set(k, String(v))
  const method = init.method ?? (init.body ? 'POST' : 'GET')
  let res!: Response
  let waited = 0
  for (let attempt = 1; ; attempt++) {
    res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${settings.apiToken}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    })
    if (res.status !== 429) break
    const hinted = retryAfterMs(res)
    const backoff = retryPolicy.baseMs * 2 ** (attempt - 1)
    const wait = Math.min(
      retryPolicy.maxWaitMs,
      Math.max(hinted ?? 0, backoff + Math.random() * backoff * 0.5),
    )
    // Give up when out of tries, or when RealtimeKit asks for a longer pause than we can wait
    if (
      attempt >= retryPolicy.attempts ||
      waited + wait > retryPolicy.budgetMs ||
      (hinted !== null && hinted > retryPolicy.maxWaitMs)
    ) {
      await res.body?.cancel().catch((): undefined => undefined)
      throw new RealtimeBusyError(
        `RealtimeKit ${method} ${path} rate limited (429) after ${attempt} tries`,
        Math.max(1, Math.ceil((hinted ?? 5000) / 1000)),
      )
    }
    await res.body?.cancel().catch((): undefined => undefined)
    waited += wait
    await sleep(wait)
  }
  const text = await res.text()
  let json: ApiResult<T> = {}
  try {
    json = text ? JSON.parse(text) : {}
  } catch {
    // not JSON
  }
  if (!res.ok || json.success === false) {
    const err = json.error
    const cfErrors = (json as { errors?: { code?: number; message?: string }[] }).errors
    const msg =
      (typeof err === 'string' ? err : err?.message) ||
      cfErrors?.map((e) => `${e.message} (code ${e.code})`).join('; ') ||
      text.slice(0, 300) ||
      res.statusText
    throw new RealtimeError(
      `RealtimeKit ${method} ${path} failed (${res.status}): ${msg}`,
      res.status,
    )
  }
  return json.data as T
}
