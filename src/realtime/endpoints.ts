import type { Endpoint, PayloadRequest } from 'payload'

import { checkIsAdmin } from '@/access/utilities'
import { toResponse } from '../lib/endpointResponse'
import { isRealtimeConfigured } from './client'
import { checkAndStoreSetup, runAppSetup } from './meeting'
import { processRecordingImports } from './recordings'
import {
  controlRecording,
  endWebinarAsStaff,
  getLiveStatus,
  getRecordingState,
  joinWebinar,
  realtimeErrorResult,
  setStudentRemoved,
  startWebinar,
  syncRecordings,
} from './service'
import {
  claimOnce,
  cleanUpDeliveries,
  handleParticipantEvent,
  handleWebhookEvent,
  isClaimed,
  isParticipantEvent,
  sha256Hex,
  verifyWebhookSignature,
  type WebhookEvent,
} from './webhook'

// REST API for live classes (all JSON). The webinar endpoints are thin wrappers over
// ./service.ts, which the server actions (src/actions/live.ts) use too.
//
//   POST /api/webinars/:id/join            -> { authToken, role, preset, meetingId?, webinar }
//                                          (the participant token is reused until near expiry)
//   GET  /api/webinars/:id/live-status     -> { status, startTime, canJoin } (cheap; the waiting
//                                          room polls it instead of /join)
//   POST /api/webinars/:id/start           staff: scheduled/live -> live, meeting opened.
//                                          draft -> 409 (schedule it first); ended -> 409 unless
//                                          body { restart: true }; cancelled -> 409
//   POST /api/webinars/:id/end             staff: stops recording, closes meeting, status -> ended
//                                          (only live or ended; others -> 409)
//   POST /api/webinars/:id/remove-student  staff: body { userId, allow? } remove a student from
//                                          the live room (join refuses them) or let them back in
//   GET  /api/webinars/:id/recording       staff: { recording: { id, status } | null, imports }
//   POST /api/webinars/:id/recording       staff: body { action: 'start' | 'stop' }
//   POST /api/webinars/:id/recordings/sync staff: queue + copy finished recordings that are missing
//   POST /api/realtimekit/webhook          RealtimeKit -> app (signature checked, deduped by rtk-uuid;
//                                          participant events are idempotent by peer id instead)
//   POST /api/realtimekit/cron             cron job (custom-worker.ts) or admin: continue copies
//   POST /api/realtimekit/setup            admin: create presets + register webhook
//   GET  /api/realtimekit/status           admin: is RealtimeKit configured?

const json = (body: unknown, status = 200) => Response.json(body, { status })
const fail = (status: number, error: string, extra?: object) => json({ error, ...extra }, status)

/** RealtimeKit errors thrown outside the services (setup) answer like the services do */
const handleErrors =
  (fn: (req: PayloadRequest) => Promise<Response>) =>
  async (req: PayloadRequest): Promise<Response> => {
    try {
      return await fn(req)
    } catch (err) {
      const result = realtimeErrorResult(req, err)
      if (result) return toResponse(result)
      throw err
    }
  }

const readBody = async <T>(req: PayloadRequest): Promise<Partial<T>> =>
  ((await req.json?.().catch(() => ({}))) ?? {}) as Partial<T>

const routeId = (req: PayloadRequest) => req.routeParams?.id

/* ---------------- webinar endpoints (thin wrappers over ./service) ---------------- */

const join: Endpoint = {
  path: '/:id/join',
  method: 'post',
  handler: async (req) => toResponse(await joinWebinar(req, routeId(req))),
}

const liveStatus: Endpoint = {
  path: '/:id/live-status',
  method: 'get',
  handler: async (req) => {
    const result = await getLiveStatus(req, routeId(req))
    return toResponse(result, result.ok ? { 'Cache-Control': 'private, max-age=5' } : undefined)
  },
}

const start: Endpoint = {
  path: '/:id/start',
  method: 'post',
  handler: async (req) => {
    const body = await readBody<{ restart: boolean }>(req)
    return toResponse(await startWebinar(req, routeId(req), { restart: body.restart === true }))
  },
}

const end: Endpoint = {
  path: '/:id/end',
  method: 'post',
  handler: async (req) => toResponse(await endWebinarAsStaff(req, routeId(req))),
}

const removeStudent: Endpoint = {
  path: '/:id/remove-student',
  method: 'post',
  handler: async (req) => {
    const body = await readBody<{ userId: unknown; allow: unknown }>(req)
    return toResponse(await setStudentRemoved(req, routeId(req), body))
  },
}

const recordingStatus: Endpoint = {
  path: '/:id/recording',
  method: 'get',
  handler: async (req) => toResponse(await getRecordingState(req, routeId(req))),
}

const recordingControl: Endpoint = {
  path: '/:id/recording',
  method: 'post',
  handler: async (req) => {
    const body = await readBody<{ action: string }>(req)
    return toResponse(await controlRecording(req, routeId(req), body.action))
  },
}

const syncRecordingsEndpoint: Endpoint = {
  path: '/:id/recordings/sync',
  method: 'post',
  handler: async (req) => toResponse(await syncRecordings(req, routeId(req))),
}

export const webinarEndpoints: Endpoint[] = [
  join,
  liveStatus,
  start,
  end,
  removeStudent,
  recordingStatus,
  recordingControl,
  syncRecordingsEndpoint,
]

/* ---------------- root endpoints ---------------- */

const webhook: Endpoint = {
  path: '/realtimekit/webhook',
  method: 'post',
  disableAuth: true,
  handler: async (req) => {
    const body = await req.arrayBuffer!()
    let ok = false
    try {
      ok = await verifyWebhookSignature(body, req.headers.get('rtk-signature'))
    } catch (err) {
      req.payload.logger.error({ err: String(err), msg: 'RealtimeKit webhook key error' })
      return fail(503, 'Could not verify signature right now.')
    }
    if (!ok) return fail(401, 'Invalid signature.')

    let event: WebhookEvent
    try {
      event = JSON.parse(new TextDecoder().decode(body))
    } catch {
      return fail(400, 'Invalid JSON.')
    }

    // Participant join/leave: the busiest events (one per student per connection). They are
    // idempotent by peer id (unique attendance.peer_id), so they skip the delivery dedup
    // writes and cost at most a few queries.
    if (isParticipantEvent(event)) {
      try {
        const result = await handleParticipantEvent(req, event)
        return json({ ok: true, result })
      } catch (err) {
        req.payload.logger.error({
          err: String(err),
          event: event.event,
          msg: 'RealtimeKit webhook failed',
        })
        return fail(500, 'Webhook processing failed.')
      }
    }

    // Each delivery has a unique rtk-uuid: a repeated delivery is answered but not handled again
    const deliveryId = req.headers.get('rtk-uuid')?.trim() || null
    const deliveryKey = deliveryId ? `delivery:${deliveryId}` : null
    if (deliveryKey && (await isClaimed(req, deliveryKey))) {
      return json({ ok: true, result: 'duplicate delivery' })
    }

    try {
      const result = await handleWebhookEvent(req, event, `body:${await sha256Hex(body)}`)
      if (deliveryKey) await claimOnce(req, deliveryKey, event.event).catch(() => false)
      req.payload.logger.info({ msg: 'RealtimeKit webhook', event: event.event, result })
      return json({ ok: true, result })
    } catch (err) {
      // 5xx so RealtimeKit retries (handlers are idempotent)
      req.payload.logger.error({
        err: String(err),
        event: event.event,
        msg: 'RealtimeKit webhook failed',
      })
      return fail(500, 'Webhook processing failed.')
    }
  },
}

const requireAdmin = (req: PayloadRequest) =>
  checkIsAdmin(req.user) ? null : fail(req.user ? 403 : 401, 'Admins only.')

const setup: Endpoint = {
  path: '/realtimekit/setup',
  method: 'post',
  handler: handleErrors(async (req) => {
    const denied = requireAdmin(req)
    if (denied) return denied
    return json(await runAppSetup(req, { forcePresets: true }))
  }),
}

const status: Endpoint = {
  path: '/realtimekit/status',
  method: 'get',
  handler: async (req) => {
    const denied = requireAdmin(req)
    if (denied) return denied
    return json({
      configured: isRealtimeConfigured(),
      appId: Boolean(process.env.REALTIMEKIT_APP_ID),
      apiToken: Boolean(process.env.REALTIMEKIT_API_TOKEN),
      accountId: Boolean(process.env.REALTIMEKIT_ACCOUNT_ID || process.env.CLOUDFLARE_ACCOUNT_ID),
    })
  },
}

/** Secret the cron job sends, derived from PAYLOAD_SECRET (never leaves the Worker). */
export const cronKey = async (secret = process.env.PAYLOAD_SECRET || '') =>
  secret ? sha256Hex(`${secret}:realtime-cron`) : null

/** Continues recording copies and removes old webhook dedup rows. */
const cron: Endpoint = {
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

export const realtimeRootEndpoints: Endpoint[] = [webhook, setup, status, cron]
