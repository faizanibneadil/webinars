import type { Endpoint, PayloadRequest } from 'payload'

import { checkIsAdmin } from '../access'
import { canManageWebinar } from '../access/webinars'
import type { User, Webinar } from '../payload-types'
import { accessSelect, webinarRole } from './access'
import {
  RealtimeBusyError,
  RealtimeError,
  getActiveRecording,
  isRealtimeConfigured,
  listMeetingRecordings,
  removeParticipant,
  setMeetingStatus,
  startRecording,
  stopRecording,
} from './client'
import { SKIP_MEETING_HOOK, checkAndStoreSetup, ensureMeeting, runAppSetup } from './meeting'
import { presetFor } from './presets'
import { listImportJobs, processRecordingImports, queueRecordingImport } from './recordings'
import { runInBackground } from './background'
import { isRemoved } from './removed'
import { clearClassTokens, forgetParticipant, getParticipantToken } from './tokens'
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

// REST API for live classes (all JSON):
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

const handleErrors =
  (fn: (req: PayloadRequest) => Promise<Response>) =>
  async (req: PayloadRequest): Promise<Response> => {
    try {
      return await fn(req)
    } catch (err) {
      if (err instanceof RealtimeBusyError) {
        // RealtimeKit's account-wide rate limit: tell the client to try again shortly
        req.payload.logger.warn({ err: err.message, msg: 'RealtimeKit busy (429)' })
        return Response.json(
          {
            error: 'The live class service is busy. Please try again in a few seconds.',
            code: 'realtime_busy',
            retryAfter: err.retryAfter,
          },
          { status: 503, headers: { 'Retry-After': String(err.retryAfter) } },
        )
      }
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

/** Only what these endpoints use (no description, thumbnail, audit fields) */
const webinarSelect = {
  ...accessSelect,
  title: true,
  startTime: true,
  duration: true,
  features: true,
  removedStudents: true,
  meetingId: true,
} as const

const loadWebinar = async (req: PayloadRequest): Promise<Webinar | null> => {
  const id = Number(req.routeParams?.id)
  if (!Number.isInteger(id) || id <= 0) return null
  return (await req.payload
    .findByID({
      collection: 'webinars',
      id,
      depth: 0,
      overrideAccess: true,
      select: webinarSelect,
      req,
    })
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
  if (!(await webinarRole(req, webinar)).presenter) {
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

    const { presenter: isPresenter, allowed } = await webinarRole(req, webinar, user)
    if (!allowed) return fail(403, 'You do not have access to this class.')
    if (webinar.status === 'cancelled')
      return fail(409, 'This class was cancelled.', { code: 'cancelled' })
    if (!isPresenter && isRemoved(webinar, user.id)) {
      return fail(403, 'Your teacher removed you from this class.', { code: 'removed' })
    }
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
    // Tokens last the class time plus a buffer (see tokens.ts)
    const start = webinar.startTime ? new Date(webinar.startTime).getTime() : Date.now()
    const classEnd = start + (webinar.duration || 60) * 60_000
    // Chat / whiteboard toggles are enforced by the preset (RealtimeKit permissions)
    const preset = presetFor(isPresenter ? 'presenter' : 'viewer', webinar.features)
    // Reuses the stored token on a reload / rejoin: no RealtimeKit call (account rate limit)
    const { token, participantId, expiresOn } = await getParticipantToken(req, {
      webinarId: webinar.id,
      meetingId,
      userId: Number(user.id),
      userStamp: user.createdAt ?? null,
      name: user.name || user.username || `User ${user.id}`,
      preset,
      classEnd,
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

/* ---------------- live status (waiting room polling) ---------------- */

/**
 * Cheap status for the waiting room: same access rules as the live page, no RealtimeKit call,
 * no writes. Students who cannot see the class (no access, or a draft) get 403.
 */
const liveStatus: Endpoint = {
  path: '/:id/live-status',
  method: 'get',
  handler: async (req) => {
    const user = req.user as User | null
    if (!user) return fail(401, 'Please log in.')
    const id = Number(req.routeParams?.id)
    if (!Number.isInteger(id) || id <= 0) return fail(404, 'Webinar not found.')
    const webinar = (await req.payload
      .findByID({
        collection: 'webinars',
        id,
        depth: 0,
        overrideAccess: true,
        select: { ...accessSelect, startTime: true, removedStudents: true },
        req,
      })
      .catch((): null => null)) as Webinar | null
    if (!webinar) return fail(404, 'Webinar not found.')
    const { presenter, allowed } = await webinarRole(req, webinar, user)
    if (!allowed) return fail(403, 'You do not have access to this class.')
    const status = webinar.status
    const canJoin =
      isRealtimeConfigured() &&
      status !== 'cancelled' &&
      (presenter || (status === 'live' && !isRemoved(webinar, Number(user.id))))
    return Response.json(
      { status, startTime: webinar.startTime ?? null, canJoin },
      { headers: { 'Cache-Control': 'private, max-age=5' } },
    )
  },
}

/* ---------------- start / end ---------------- */

const start: Endpoint = {
  path: '/:id/start',
  method: 'post',
  handler: handleErrors(async (req) => {
    const staff = await requireStaff(req)
    if ('error' in staff) return staff.error
    const { webinar } = staff
    if (webinar.status === 'cancelled')
      return fail(409, 'This class was cancelled.', { code: 'cancelled' })
    if (webinar.status === 'draft') {
      return fail(409, 'This class is still a draft. Schedule it first, then start it.', {
        code: 'draft',
      })
    }
    if (webinar.status === 'ended') {
      const body = (await req.json?.().catch(() => ({}))) as { restart?: boolean }
      if (body?.restart !== true) {
        return fail(409, 'This class has ended. Send { "restart": true } to open it again.', {
          code: 'ended',
        })
      }
    }
    if (!isRealtimeConfigured()) {
      return fail(503, 'Live classes are not set up yet. Please contact the admin.', {
        code: 'realtime_not_configured',
      })
    }
    const meetingId = await ensureMeeting(req, webinar)
    await setMeetingStatus(meetingId, 'ACTIVE')
    // Restart: tokens from the last run are not reused (the next join refreshes them)
    if (webinar.status === 'ended') await clearClassTokens(req, webinar.id)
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
    if (webinar.status === 'cancelled')
      return fail(409, 'This class was cancelled.', { code: 'cancelled' })
    if (webinar.status === 'draft')
      return fail(409, 'This class has not started yet.', { code: 'draft' })
    // A class that never went live cannot end; cancel it instead
    if (webinar.status === 'scheduled')
      return fail(409, 'This class has not started yet. Cancel it instead.', {
        code: 'not_started',
      })
    const { updated, warnings } = await endWebinar(req, webinar)
    return json({ ok: true, webinar: publicWebinar(updated as Webinar), warnings })
  }),
}

/**
 * Stops the recording, closes the meeting (removes everyone) and marks the class ended.
 * Also used when an admin removes a teacher and ends their live classes.
 */
export const endWebinar = async (req: PayloadRequest, webinar: Webinar) => {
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
  // Stored participant tokens are not reused after the class ends
  await clearClassTokens(req, webinar.id).catch((err: unknown) =>
    warnings.push(`Could not clear tokens: ${String(err)}`),
  )
  for (const w of warnings) req.payload.logger.warn(w)
  const updated = await setStatus(req, webinar.id, 'ended')
  return { updated, warnings }
}

/* ---------------- remove a student from the room ---------------- */

const removeStudent: Endpoint = {
  path: '/:id/remove-student',
  method: 'post',
  handler: handleErrors(async (req) => {
    const staff = await requireStaff(req)
    if ('error' in staff) return staff.error
    const { webinar } = staff
    const body = (await req.json?.().catch(() => ({}))) as { userId?: unknown; allow?: unknown }
    const userId = Number(body?.userId)
    if (!Number.isInteger(userId) || userId <= 0) return fail(400, 'userId is required.')
    const allow = body?.allow === true
    // Teachers of the class cannot be removed
    if (!allow) {
      const target = await req.payload
        .findByID({ collection: 'users', id: userId, depth: 0, overrideAccess: true, req })
        .catch((): null => null)
      if (!target) return fail(404, 'User not found.')
      if (await canManageWebinar(req, webinar.id, target as User)) {
        return fail(409, 'Teachers of this class cannot be removed.', { code: 'staff' })
      }
    }
    const current = (webinar.removedStudents ?? []).map((s) =>
      typeof s === 'object' && s !== null ? s.id : s,
    ) as number[]
    const next = allow ? current.filter((id) => id !== userId) : [...new Set([...current, userId])]
    const updated = await req.payload.update({
      collection: 'webinars',
      id: webinar.id,
      data: { removedStudents: next },
      overrideAccess: true,
      depth: 0,
      context: { [SKIP_MEETING_HOOK]: true },
      req,
    })
    const warnings: string[] = []
    // Revoke their tokens so an old token cannot bring them back
    if (!allow && webinar.meetingId && isRealtimeConfigured()) {
      try {
        await removeParticipant(webinar.meetingId, String(userId))
      } catch (err) {
        warnings.push(`Could not remove participant: ${String(err)}`)
      }
    }
    // Never hand a stored token to a removed student (join also refuses them first)
    if (!allow) {
      await forgetParticipant(req, webinar.id, userId).catch((err: unknown) =>
        warnings.push(`Could not forget participant token: ${String(err)}`),
      )
    }
    for (const w of warnings) req.payload.logger.warn(w)
    return json({
      ok: true,
      removedStudents: (updated as Webinar).removedStudents ?? [],
      warnings,
    })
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
    const imports = await listImportJobs(req.payload, webinar.id)
    if (!webinar.meetingId || !isRealtimeConfigured()) return json({ recording: null, imports })
    const active = await getActiveRecording(webinar.meetingId)
    return json({
      recording: active ? { id: active.id, status: active.status } : null,
      imports,
    })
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
    const results: { id: string; status: string; [k: string]: unknown }[] = []
    if (webinar.meetingId && isRealtimeConfigured()) {
      for (const rec of await listMeetingRecordings(webinar.meetingId)) {
        try {
          results.push({ id: rec.id, ...(await queueRecordingImport(req.payload, webinar, rec)) })
        } catch (err) {
          results.push({ id: rec.id, status: 'failed', reason: String(err) })
        }
      }
    }
    // Copy in the background (big files continue from the cron job)
    const mode = await runInBackground(req.payload, `recording sync ${webinar.id}`, () =>
      processRecordingImports(req.payload, {
        webinarId: webinar.id,
        deadline: Date.now() + 20_000,
      }),
    )
    return json({ results, background: mode === 'background' })
  }),
}

export const webinarEndpoints: Endpoint[] = [
  join,
  liveStatus,
  start,
  end,
  removeStudent,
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
