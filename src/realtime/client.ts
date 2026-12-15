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

export class RealtimeError extends Error {
  status: number
  constructor(message: string, status = 500) {
    super(message)
    this.name = 'RealtimeError'
    this.status = status
  }
}

export class RealtimeNotConfiguredError extends RealtimeError {
  constructor() {
    super(
      'Live classes are not set up yet: RealtimeKit app id / API token are missing on the server.',
      503,
    )
    this.name = 'RealtimeNotConfiguredError'
  }
}

/** RealtimeKit kept answering 429 (account-wide API rate limit): the caller should retry later. */
export class RealtimeBusyError extends RealtimeError {
  retryAfter: number
  constructor(message: string, retryAfter: number) {
    super(message, 429)
    this.name = 'RealtimeBusyError'
    this.retryAfter = retryAfter
  }
}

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

/* ---------------- meetings ---------------- */

export type RtkMeeting = { id: string; title?: string; status?: 'ACTIVE' | 'INACTIVE' }

export const createMeeting = (title: string) =>
  rtk<RtkMeeting>('/meetings', {
    body: { title: title.slice(0, 200), record_on_start: false, persist_chat: true },
  })

/** ACTIVE lets people join; INACTIVE removes everyone and blocks new joins. */
export const setMeetingStatus = (meetingId: string, status: 'ACTIVE' | 'INACTIVE') =>
  rtk<RtkMeeting>(`/meetings/${meetingId}`, { method: 'PATCH', body: { status } })

/* ---------------- participants ---------------- */

export type RtkParticipant = {
  id: string
  token?: string
  custom_participant_id?: string
  preset_name?: string
}

const listParticipants = async (meetingId: string): Promise<RtkParticipant[]> => {
  const all: RtkParticipant[] = []
  for (let page = 1; page <= 50; page++) {
    const batch = await rtk<RtkParticipant[]>(`/meetings/${meetingId}/participants`, {
      query: { page_no: page, per_page: 100 },
    })
    if (!Array.isArray(batch) || !batch.length) break
    all.push(...batch)
    if (batch.length < 100) break
  }
  return all
}

/**
 * Adds a user to a meeting and returns a fresh auth token. If the user was already added
 * (same custom id), their participant is updated to the right preset and the token refreshed.
 */
export const addParticipant = async (
  meetingId: string,
  input: { userId: string; name: string; preset: string; picture?: string; expiresOn?: Date },
): Promise<{ participantId: string; token: string }> => {
  const token = input.expiresOn ? { expires_on: input.expiresOn.toISOString() } : undefined
  try {
    const p = await rtk<RtkParticipant>(`/meetings/${meetingId}/participants`, {
      body: {
        name: input.name,
        preset_name: input.preset,
        custom_participant_id: input.userId,
        ...(input.picture ? { picture: input.picture } : {}),
        ...(token ? { token } : {}),
      },
    })
    if (!p?.token) throw new RealtimeError('RealtimeKit returned no participant token')
    return { participantId: p.id, token: p.token }
  } catch (err) {
    // Already a participant: reuse it (fix the preset if the user's role changed)
    if (
      !(err instanceof RealtimeError) ||
      err instanceof RealtimeBusyError ||
      err.status >= 500 ||
      err.status === 401 ||
      err.status === 403
    ) {
      throw err
    }
    const existing = (await listParticipants(meetingId)).find(
      (p) => p.custom_participant_id === input.userId,
    )
    if (!existing) throw err
    if (existing.preset_name !== input.preset) {
      await rtk(`/meetings/${meetingId}/participants/${existing.id}`, {
        method: 'PATCH',
        body: { name: input.name, preset_name: input.preset },
      })
    }
    const refreshed = await rtk<{ token: string }>(
      `/meetings/${meetingId}/participants/${existing.id}/token`,
      { method: 'POST', body: token ?? {} },
    )
    if (!refreshed?.token) throw err
    return { participantId: existing.id, token: refreshed.token }
  }
}

/**
 * New token for a participant we already know (no add-participant call, no list). Changes the
 * preset first when it differs (role or class feature change). Old tokens stay valid until
 * they expire. A 404 means the participant is gone: the caller adds them again.
 */
export const refreshParticipant = async (
  meetingId: string,
  participantId: string,
  input: { preset?: string; name?: string; expiresOn?: Date },
): Promise<{ participantId: string; token: string }> => {
  if (input.preset) {
    await rtk(`/meetings/${meetingId}/participants/${participantId}`, {
      method: 'PATCH',
      body: { preset_name: input.preset, ...(input.name ? { name: input.name } : {}) },
    })
  }
  const refreshed = await rtk<{ token: string }>(
    `/meetings/${meetingId}/participants/${participantId}/token`,
    { method: 'POST', body: input.expiresOn ? { expires_on: input.expiresOn.toISOString() } : {} },
  )
  if (!refreshed?.token) throw new RealtimeError('RealtimeKit returned no participant token')
  return { participantId, token: refreshed.token }
}

/**
 * Deletes a user's participant from a meeting: revokes all their tokens and removes them from
 * the live session at once. Returns false when the user was never added.
 */
export const removeParticipant = async (meetingId: string, userId: string): Promise<boolean> => {
  const existing = (await listParticipants(meetingId)).filter(
    (p) => p.custom_participant_id === userId,
  )
  for (const p of existing) {
    await rtk(`/meetings/${meetingId}/participants/${p.id}`, { method: 'DELETE' })
  }
  return existing.length > 0
}

/* ---------------- recordings ---------------- */

export type RtkRecording = {
  id: string
  status: 'INVOKED' | 'RECORDING' | 'UPLOADING' | 'UPLOADED' | 'ERRORED' | 'PAUSED'
  meeting_id?: string
  download_url?: string | null
  download_url_expiry?: string | null
  file_size?: number | string | null
  recording_duration?: number | null
  output_file_name?: string | null
  started_time?: string | null
  stopped_time?: string | null
}

export const startRecording = (meetingId: string, fileNamePrefix?: string) =>
  rtk<RtkRecording>('/recordings', {
    body: {
      meeting_id: meetingId,
      ...(fileNamePrefix ? { file_name_prefix: fileNamePrefix } : {}),
    },
  })

/** The running recording of a meeting, or null when nothing is being recorded. */
export const getActiveRecording = async (meetingId: string): Promise<RtkRecording | null> => {
  try {
    const rec = await rtk<RtkRecording>(`/recordings/active-recording/${meetingId}`)
    return rec?.id ? rec : null
  } catch (err) {
    if (err instanceof RealtimeError && (err.status === 404 || err.status === 400)) return null
    throw err
  }
}

export const stopRecording = (recordingId: string) =>
  rtk<RtkRecording>(`/recordings/${recordingId}`, { method: 'PUT', body: { action: 'stop' } })

export const getRecording = (recordingId: string) => rtk<RtkRecording>(`/recordings/${recordingId}`)

export const listMeetingRecordings = async (meetingId: string): Promise<RtkRecording[]> => {
  const PER_PAGE = 100
  const all: RtkRecording[] = []
  const seen = new Set<string>()
  for (let page = 1; page <= 20; page++) {
    const data = await rtk<RtkRecording[] | { recordings?: RtkRecording[] }>('/recordings', {
      query: { meeting_id: meetingId, page_no: page, per_page: PER_PAGE },
    })
    const batch = Array.isArray(data) ? data : (data?.recordings ?? [])
    const fresh = batch.filter((r) => r?.id && !seen.has(r.id))
    for (const r of fresh) seen.add(r.id)
    all.push(...fresh)
    // Stop on a short page, or when the API ignores page_no and repeats the same list
    if (batch.length < PER_PAGE || !fresh.length) break
  }
  return all.filter((r) => !r.meeting_id || r.meeting_id === meetingId)
}

/* ---------------- presets & webhooks (setup) ---------------- */

export type RtkPreset = { id: string; name: string }

export const listPresets = async (): Promise<RtkPreset[]> => {
  const data = await rtk<RtkPreset[]>('/presets', { query: { per_page: 100 } })
  return Array.isArray(data) ? data : []
}

export const createPreset = (preset: object) => rtk<RtkPreset>('/presets', { body: preset })

export const updatePreset = (id: string, preset: object) =>
  rtk<RtkPreset>(`/presets/${id}`, { method: 'PATCH', body: preset })

export type RtkWebhook = {
  id: string
  name?: string
  url: string
  events?: string[]
  enabled?: boolean
}

export const listWebhooks = async (): Promise<RtkWebhook[]> => {
  try {
    const data = await rtk<RtkWebhook[]>('/webhooks')
    return Array.isArray(data) ? data : []
  } catch (err) {
    // RealtimeKit answers 404 "Webhook not found" when the app has no webhooks yet
    if (err instanceof RealtimeError && err.status === 404) return []
    throw err
  }
}

export const createWebhook = (url: string, events: string[]) =>
  rtk<RtkWebhook>('/webhooks', { body: { name: 'webinars app', url, events, enabled: true } })

/**
 * Explains an authentication failure without revealing secrets: is the token itself valid
 * (as a user token or an account token), and do the ids look right?
 */
export const diagnoseCredentials = async () => {
  const s = getRealtimeSettings()
  if (!s) return { configured: false }
  const check = async (url: string) => {
    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${s.apiToken}` } })
      const j = (await res.json().catch(() => ({}))) as { result?: { status?: string } }
      return { http: res.status, status: j.result?.status ?? null }
    } catch (err) {
      return { http: 0, status: String(err).slice(0, 100) }
    }
  }
  const base = 'https://api.cloudflare.com/client/v4'
  return {
    configured: true,
    userToken: await check(`${base}/user/tokens/verify`),
    accountToken: await check(`${base}/accounts/${s.accountId}/tokens/verify`),
    accountIdLooksRight: /^[0-9a-f]{32}$/.test(s.accountId),
    appIdLooksLikeUuid: /^[0-9a-f-]{36}$/i.test(s.appId),
    tokenLength: s.apiToken.length,
  }
}
