import type { PayloadRequest } from 'payload'

import type { Webinar } from '../payload-types'
import {
  createMeeting,
  diagnoseCredentials,
  createPreset,
  createWebhook,
  isRealtimeConfigured,
  listPresets,
  listWebhooks,
  updatePreset,
} from './client'
import { PRESETS_VERSION, presetDefinitions } from './presets'

/** Production address, used when the request does not tell (e.g. the cron job). */
export const PRODUCTION_URL = 'https://webinars.devslix.com'

export const WEBHOOK_PATH = '/api/realtimekit/webhook'
export const WEBHOOK_EVENTS = [
  'meeting.started',
  'meeting.ended',
  'meeting.participantJoined',
  'meeting.participantLeft',
  'recording.statusUpdate',
]

/** Context flag so our own webinar updates don't re-run the meeting hook. */
export const SKIP_MEETING_HOOK = 'skipRealtimeMeetingHook'

/**
 * Returns the webinar's RealtimeKit meeting id, creating the meeting first when needed.
 * meetingId is only ever written here (server code, overrideAccess).
 */
export const ensureMeeting = async (
  req: PayloadRequest,
  webinar: Pick<Webinar, 'id' | 'title' | 'meetingId'>,
): Promise<string> => {
  if (webinar.meetingId) return webinar.meetingId
  // Re-read: another request may have just created it
  const fresh = await req.payload.findByID({
    collection: 'webinars',
    id: webinar.id,
    depth: 0,
    overrideAccess: true,
    select: { meetingId: true, title: true },
    req,
  })
  if (fresh?.meetingId) return fresh.meetingId

  await ensureAppSetup(req).catch((err) =>
    req.payload.logger.warn({ err: String(err), msg: 'RealtimeKit setup check failed' }),
  )
  const meeting = await createMeeting(fresh?.title || webinar.title || `Webinar ${webinar.id}`)
  await req.payload.update({
    collection: 'webinars',
    id: webinar.id,
    data: { meetingId: meeting.id },
    overrideAccess: true,
    depth: 0,
    context: { [SKIP_MEETING_HOOK]: true },
    req,
  })
  return meeting.id
}

/* ---------------- one-time app setup (presets + webhook) ---------------- */

export type SetupReport = {
  configured: boolean
  presets: { name: string; status: 'exists' | 'created' | 'updated' | 'failed'; error?: string }[]
  /** PRESETS_VERSION when every preset matches the definitions (absent after a failure) */
  presetsVersion?: string
  webhook: {
    url: string | null
    status: 'exists' | 'created' | 'skipped' | 'failed'
    error?: string
  }
}

/** Public base URL of the app, used to register the webhook. */
export const getPublicUrl = (req?: PayloadRequest): string | null => {
  const fromEnv = process.env.PUBLIC_SERVER_URL || process.env.NEXT_PUBLIC_SERVER_URL
  if (fromEnv) return fromEnv.replace(/\/$/, '')
  try {
    if (req?.url) {
      const { origin, hostname } = new URL(req.url)
      // In-process requests (the cron job) can arrive without a Host header: "https://undefined"
      if (hostname.includes('.') && hostname !== 'undefined') return origin
    }
  } catch {
    // fall through
  }
  return process.env.NODE_ENV === 'production' ? PRODUCTION_URL : null
}

/**
 * Makes sure the presets exist (and match the definitions) and the webhook points at this app.
 * Safe to run many times. Existing presets are updated when `appliedPresetsVersion` (from the
 * last stored report) is not the current PRESETS_VERSION, or always with `forcePresets`.
 */
export const runAppSetup = async (
  req: PayloadRequest,
  opts: { appliedPresetsVersion?: string | null; forcePresets?: boolean } = {},
): Promise<SetupReport> => {
  const report: SetupReport = {
    configured: isRealtimeConfigured(),
    presets: [],
    webhook: { url: null, status: 'skipped' },
  }
  if (!report.configured) return report

  const existing = new Map((await listPresets()).map((p) => [p.name, p.id]))
  const update = opts.forcePresets || opts.appliedPresetsVersion !== PRESETS_VERSION
  for (const def of presetDefinitions) {
    const id = existing.get(def.name)
    if (id) {
      if (!update) {
        report.presets.push({ name: def.name, status: 'exists' })
        continue
      }
      try {
        // Not the name: renaming would break the preset_name used at join
        const { name: _name, ...changes } = def
        await updatePreset(id, changes)
        report.presets.push({ name: def.name, status: 'updated' })
      } catch (err) {
        report.presets.push({ name: def.name, status: 'failed', error: String(err) })
      }
      continue
    }
    try {
      await createPreset(def)
      report.presets.push({ name: def.name, status: 'created' })
    } catch (err) {
      report.presets.push({ name: def.name, status: 'failed', error: String(err) })
    }
  }

  if (report.presets.every((p) => p.status !== 'failed')) report.presetsVersion = PRESETS_VERSION

  const base = getPublicUrl(req)
  if (!base || !base.startsWith('https://')) {
    report.webhook = {
      url: base ? base + WEBHOOK_PATH : null,
      status: 'skipped',
      error: 'needs a public https URL',
    }
    return report
  }
  const url = base + WEBHOOK_PATH
  report.webhook.url = url
  try {
    const hooks = await listWebhooks()
    if (hooks.some((h) => h.url === url)) {
      report.webhook.status = 'exists'
    } else {
      await createWebhook(url, WEBHOOK_EVENTS)
      report.webhook.status = 'created'
    }
  } catch (err) {
    report.webhook = { url, status: 'failed', error: String(err) }
  }
  return report
}

let setupDone: Promise<SetupReport> | null = null

/** Runs the setup once per Worker instance (production only, so previews never register hooks). */
export const ensureAppSetup = async (req: PayloadRequest) => {
  if (process.env.NODE_ENV !== 'production' || process.env.REALTIMEKIT_AUTO_SETUP === 'false')
    return
  if (!setupDone) {
    setupDone = getStoredSetupReport(req)
      .catch((): null => null)
      .then((stored) => runAppSetup(req, { appliedPresetsVersion: stored?.presetsVersion }))
      .catch((err) => {
        setupDone = null
        throw err
      })
  }
  return setupDone
}

/* ---------------- health check (cron) ---------------- */

const SETUP_REPORT_KEY = 'realtimekit:setup-report'

export type StoredSetupReport = SetupReport & {
  checkedAt: string
  error?: string
  diagnosis?: unknown
}

/**
 * Runs the setup as a health check (presets, webhook, API token) and keeps the latest result
 * in a webhook-deliveries row, so the admin overview can show problems. Run by the cron job.
 */
export const checkAndStoreSetup = async (req: PayloadRequest): Promise<StoredSetupReport> => {
  let report: StoredSetupReport
  try {
    const stored = await getStoredSetupReport(req).catch((): null => null)
    report = {
      ...(await runAppSetup(req, { appliedPresetsVersion: stored?.presetsVersion })),
      checkedAt: new Date().toISOString(),
    }
  } catch (err) {
    report = {
      configured: isRealtimeConfigured(),
      presets: [],
      webhook: { url: null, status: 'failed' },
      checkedAt: new Date().toISOString(),
      error: String(err).slice(0, 500),
      diagnosis: await diagnoseCredentials().catch((e: unknown) => String(e)),
    }
  }
  // Delete + create keeps createdAt fresh (old dedup rows are removed by createdAt)
  await req.payload.delete({
    collection: 'webhook-deliveries',
    where: { key: { equals: SETUP_REPORT_KEY } },
    overrideAccess: true,
    req,
  })
  await req.payload.create({
    collection: 'webhook-deliveries',
    data: { key: SETUP_REPORT_KEY, event: JSON.stringify(report) },
    overrideAccess: true,
    req,
  })
  return report
}

export const getStoredSetupReport = async (
  req: Pick<PayloadRequest, 'payload'>,
): Promise<StoredSetupReport | null> => {
  const res = await req.payload.find({
    collection: 'webhook-deliveries',
    where: { key: { equals: SETUP_REPORT_KEY } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  try {
    return res.docs[0]?.event ? (JSON.parse(res.docs[0].event) as StoredSetupReport) : null
  } catch {
    return null
  }
}

/** Short human text for problems in a stored report, or null when all is fine. */
export const setupProblem = (r: StoredSetupReport | null): string | null => {
  if (!r || !r.configured) return null
  if (r.error) return r.error
  const bad = r.presets.filter((p) => p.status === 'failed')
  if (bad.length)
    return `Presets could not be created: ${bad.map((p) => `${p.name} (${p.error})`).join('; ')}`
  if (r.webhook.status === 'failed') return `Webhook could not be registered: ${r.webhook.error}`
  return null
}
