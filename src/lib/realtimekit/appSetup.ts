import type { PayloadRequest } from 'payload'

import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { createPreset, listPresets, updatePreset } from '@/lib/realtimekit/api/presets'
import { presetDefinitions, PRESETS_VERSION } from './presets'
import { createWebhook, listWebhooks } from '@/lib/realtimekit/api/webhooks'
import { getStoredSetupReport } from './setupReport'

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
