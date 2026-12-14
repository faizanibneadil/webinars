import type { Endpoint, PayloadRequest } from 'payload'

import { checkIsAdmin } from '../access'
import { canAccessWebinar, canManageWebinar } from '../access/webinars'
import type { User, Webinar } from '../payload-types'
import {
  RealtimeError,
  addParticipant,
  getActiveRecording,
  isRealtimeConfigured,
  listMeetingRecordings,
  setMeetingStatus,
  startRecording,
  stopRecording,
} from './client'
import { SKIP_MEETING_HOOK, ensureMeeting, runAppSetup } from './meeting'
import { PRESENTER_PRESET, VIEWER_PRESET } from './presets'
import { importRecording } from './recordings'
import { handleWebhookEvent, verifyWebhookSignature, type WebhookEvent } from './webhook'

// REST API for live classes (all JSON):
//
//   POST /api/webinars/:id/join            -> { authToken, role, preset, meetingId?, webinar }
//   POST /api/webinars/:id/start           staff: status -> live, meeting opened
//   POST /api/webinars/:id/end             staff: stops recording, closes meeting, status -> ended
//   GET  /api/webinars/:id/recording       staff: { recording: { id, status } | null }
//   POST /api/webinars/:id/recording       staff: body { action: 'start' | 'stop' }
//   POST /api/webinars/:id/recordings/sync staff: import finished recordings that are missing
//   POST /api/realtimekit/webhook          RealtimeKit -> app (signature checked)
//   POST /api/realtimekit/setup            admin: create presets + register webhook
//   GET  /api/realtimekit/status           admin: is RealtimeKit configured?

const json = (body: unknown, status = 200) => Response.json(body, { status })
const fail = (status: number, error: string, extra?: object) => json({ error, ...extra }, status)

const handleErrors =
  (fn: (req: PayloadRequest) => Promise<Response>) =>
  async (req: PayloadRequest): Promise<Response> => {
    try {
      return await fn(req)
    } catch (err) {
      if (err instanceof RealtimeError) {
        req.payload.logger.error({ err: err.message, msg: 'RealtimeKit request failed' })
        const notConfigured = err.name === 'RealtimeNotConfiguredError'
        return fail(
          notConfigured ? 503 : 502,
          notConfigured ? err.message : 'Live class service error. Please try again.',
          {
            code: notConfigured ? 'realtime_not_configured' : 'realtime_error',
          },
        )
      }
      throw err
    }
  }

const loadWebinar = async (req: PayloadRequest): Promise<Webinar | null> => {
  const id = Number(req.routeParams?.id)
  if (!Number.isInteger(id) || id <= 0) return null
  return (await req.payload
    .findByID({ collection: 'webinars', id, depth: 0, overrideAccess: true, req })
    .catch((): null => null)) as Webinar | null
}

const publicWebinar = (w: Webinar) => ({
  id: w.id,
  title: w.title,
  status: w.status,
  startTime: w.startTime,
  duration: w.duration,
  features: w.features,
})

const requireStaff = async (
  req: PayloadRequest,
): Promise<{ error: Response } | { webinar: Webinar }> => {
  if (!req.user) return { error: fail(401, 'Please log in.') }
  const webinar = await loadWebinar(req)
  if (!webinar) return { error: fail(404, 'Webinar not found.') }
  if (!(await canManageWebinar(req, webinar.id))) {
    return { error: fail(403, 'Only the host, co-hosts or an admin can do this.') }
  }
  return { webinar }
}

const setStatus = (req: PayloadRequest, id: number, status: Webinar['status']) =>
  req.payload.update({
    collection: 'webinars',
    id,
    data: { status },
    overrideAccess: true,
    depth: 0,
    context: { [SKIP_MEETING_HOOK]: true },
    req,
  })

/* ---------------- join ---------------- */

const join: Endpoint = {
  path: '/:id/join',
  method: 'post',
  handler: handleErrors(async (req) => {
    const user = req.user as User | null
    if (!user) return fail(401, 'Please log in.')
    const webinar = await loadWebinar(req)
    if (!webinar) return fail(404, 'Webinar not found.')

    const isPresenter = await canManageWebinar(req, webinar.id)
    if (!isPresenter && !(await canAccessWebinar(req, webinar.id))) {
      return fail(403, 'You do not have access to this class.')
    }
    if (webinar.status === 'cancelled')
      return fail(409, 'This class was cancelled.', { code: 'cancelled' })
    if (!isPresenter && webinar.status !== 'live') {
      return fail(
        409,
        webinar.status === 'ended' ? 'This class has ended.' : 'This class has not started yet.',
        {
          code: webinar.status === 'ended' ? 'ended' : 'not_started',
          webinar: publicWebinar(webinar),
        },
      )
    }
    if (!isRealtimeConfigured()) {
      return fail(503, 'Live classes are not set up yet. Please contact the admin.', {
        code: 'realtime_not_configured',
      })
    }

    const meetingId = await ensureMeeting(req, webinar)
    // Token valid for the class time plus a buffer (at least 3 hours from now)
    const start = webinar.startTime ? new Date(webinar.startTime).getTime() : Date.now()
    const classEnd = start + (webinar.duration || 60) * 60_000
    const expiresOn = new Date(Math.max(classEnd + 2 * 3600_000, Date.now() + 3 * 3600_000))
    const preset = isPresenter ? PRESENTER_PRESET : VIEWER_PRESET
    const { token, participantId } = await addParticipant(meetingId, {
      userId: String(user.id),
      name: user.name || user.username || `User ${user.id}`,
      preset,
      expiresOn,
    })
    return json({
      authToken: token,
      participantId,
      role: isPresenter ? 'presenter' : 'viewer',
      preset,
      expiresOn: expiresOn.toISOString(),
      // Only staff may see the meeting id (same rule as the field)
      ...(isPresenter ? { meetingId } : {}),
      webinar: publicWebinar(webinar),
    })
  }),
}

/* ---------------- start / end ---------------- */

const start: Endpoint = {
  path: '/:id/start',
  method: 'post',
  handler: handleErrors(async (req) => {
    const staff = await requireStaff(req)
    if ('error' in staff) return staff.error
    const { webinar } = staff
    if (webinar.status === 'cancelled') return fail(409, 'This class was cancelled.')
    if (!isRealtimeConfigured()) {
      return fail(503, 'Live classes are not set up yet. Please contact the admin.', {
        code: 'realtime_not_configured',
      })
    }
    const meetingId = await ensureMeeting(req, webinar)
    await setMeetingStatus(meetingId, 'ACTIVE')
    const updated = await setStatus(req, webinar.id, 'live')
    return json({ ok: true, webinar: publicWebinar(updated as Webinar) })
  }),
}

const end: Endpoint = {
  path: '/:id/end',
  method: 'post',
  handler: handleErrors(async (req) => {
    const staff = await requireStaff(req)
    if ('error' in staff) return staff.error
    const { webinar } = staff
    const warnings: string[] = []
    if (webinar.meetingId && isRealtimeConfigured()) {
      try {
        const active = await getActiveRecording(webinar.meetingId)
        if (active) await stopRecording(active.id)
      } catch (err) {
        warnings.push(`Could not stop recording: ${String(err)}`)
      }
      try {
        // Removes everyone and blocks new joins; start() opens it again
        await setMeetingStatus(webinar.meetingId, 'INACTIVE')
      } catch (err) {
        warnings.push(`Could not close meeting: ${String(err)}`)
      }
    }
    for (const w of warnings) req.payload.logger.warn(w)
    const updated = await setStatus(req, webinar.id, 'ended')
    return json({ ok: true, webinar: publicWebinar(updated as Webinar), warnings })
  }),
}

/* ---------------- recording ---------------- */

const recordingStatus: Endpoint = {
  path: '/:id/recording',
  method: 'get',
  handler: handleErrors(async (req) => {
    const staff = await requireStaff(req)
    if ('error' in staff) return staff.error
    const { webinar } = staff
    if (!webinar.meetingId || !isRealtimeConfigured()) return json({ recording: null })
    const active = await getActiveRecording(webinar.meetingId)
    return json({ recording: active ? { id: active.id, status: active.status } : null })
  }),
}

const recordingControl: Endpoint = {
  path: '/:id/recording',
  method: 'post',
  handler: handleErrors(async (req) => {
    const staff = await requireStaff(req)
    if ('error' in staff) return staff.error
    const { webinar } = staff
    const body = (await req.json?.().catch(() => ({}))) as { action?: string }
    const action = body?.action
    if (action !== 'start' && action !== 'stop')
      return fail(400, 'action must be "start" or "stop".')
    if (!isRealtimeConfigured()) {
      return fail(503, 'Live classes are not set up yet.', { code: 'realtime_not_configured' })
    }
    if (webinar.status !== 'live') return fail(409, 'Recording only works while the class is live.')
    const meetingId = await ensureMeeting(req, webinar)
    const active = await getActiveRecording(meetingId)
    if (action === 'start') {
      if (active) return json({ recording: { id: active.id, status: active.status } })
      const rec = await startRecording(meetingId, `webinar-${webinar.id}`)
      return json({ recording: { id: rec.id, status: rec.status } })
    }
    if (!active) return json({ recording: null })
    const rec = await stopRecording(active.id)
    return json({ recording: { id: rec?.id ?? active.id, status: rec?.status ?? 'UPLOADING' } })
  }),
}

const syncRecordings: Endpoint = {
  path: '/:id/recordings/sync',
  method: 'post',
  handler: handleErrors(async (req) => {
    const staff = await requireStaff(req)
    if ('error' in staff) return staff.error
    const { webinar } = staff
    if (!webinar.meetingId || !isRealtimeConfigured()) return json({ results: [] })
    const results = []
    for (const rec of await listMeetingRecordings(webinar.meetingId)) {
      try {
        results.push({ id: rec.id, ...(await importRecording(req, webinar, rec)) })
      } catch (err) {
        results.push({ id: rec.id, status: 'failed', reason: String(err) })
      }
    }
    return json({ results })
  }),
}

export const webinarEndpoints: Endpoint[] = [
  join,
  start,
  end,
  recordingStatus,
  recordingControl,
  syncRecordings,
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
    try {
      const result = await handleWebhookEvent(req, event)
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
    return json(await runAppSetup(req))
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

export const realtimeRootEndpoints: Endpoint[] = [webhook, setup, status]
