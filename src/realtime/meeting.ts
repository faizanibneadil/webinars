import type { PayloadRequest } from 'payload'

import type { Webinar } from '../payload-types'
import {
  createMeeting,
  createPreset,
  createWebhook,
  isRealtimeConfigured,
  listPresets,
  listWebhooks,
} from './client'
import { presetDefinitions } from './presets'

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
  presets: { name: string; status: 'exists' | 'created' | 'failed'; error?: string }[]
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
    return req?.url ? new URL(req.url).origin : null
  } catch {
    return null
  }
}

/** Makes sure the presets exist and the webhook points at this app. Safe to run many times. */
export const runAppSetup = async (req: PayloadRequest): Promise<SetupReport> => {
  const report: SetupReport = {
    configured: isRealtimeConfigured(),
    presets: [],
    webhook: { url: null, status: 'skipped' },
  }
  if (!report.configured) return report

  const existing = new Set((await listPresets()).map((p) => p.name))
  for (const def of presetDefinitions) {
    if (existing.has(def.name)) {
      report.presets.push({ name: def.name, status: 'exists' })
      continue
    }
    try {
      await createPreset(def)
      report.presets.push({ name: def.name, status: 'created' })
    } catch (err) {
      report.presets.push({ name: def.name, status: 'failed', error: String(err) })
    }
  }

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
    setupDone = runAppSetup(req).catch((err) => {
      setupDone = null
      throw err
    })
  }
  return setupDone
}
