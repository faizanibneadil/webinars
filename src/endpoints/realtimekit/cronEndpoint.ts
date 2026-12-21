import type { Endpoint } from 'payload'

import { sha256Hex } from '@/lib/realtimekit/webhook/sha256Hex'
import { json, requireAdmin } from './responses'
import { checkAndStoreSetup } from '@/lib/realtimekit/setupReport'
import { processRecordingImports } from '@/lib/realtimekit/recordings/processRecordingImports'
import { cleanUpDeliveries } from '@/lib/realtimekit/webhook/deliveries'

/** Secret the cron job sends, derived from PAYLOAD_SECRET (never leaves the Worker). */
export const cronKey = async (secret = process.env.PAYLOAD_SECRET || '') =>
  secret ? sha256Hex(`${secret}:realtime-cron`) : null

/** Continues recording copies and removes old webhook dedup rows. */
export const cron: Endpoint = {
  path: '/realtimekit/cron',
  method: 'post',
  handler: async (req) => {
    const expected = await cronKey()
    const sent = req.headers.get('x-cron-key')
    const fromCron = Boolean(expected && sent && sent === expected)
    if (!fromCron) {
      const denied = requireAdmin(req)
      if (denied) return denied
    }
    // Health check + one-time setup (presets, webhook); the result shows on /manage
    const setupReport = fromCron
      ? await checkAndStoreSetup(req).catch((err: unknown) => ({ error: String(err) }))
      : undefined
    // Cron runs may take up to 15 minutes; an admin request is kept short
    const budget = fromCron ? 12 * 60_000 : 20_000
    const results = await processRecordingImports(req.payload, {
      deadline: Date.now() + budget,
    })
    const cleaned = await cleanUpDeliveries(req).catch(() => 0)
    return json({ ok: true, results, cleaned, setupReport })
  },
}
