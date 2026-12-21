import type { PayloadRequest } from 'payload'

import { canManageWebinar } from '@/utilities/canManageWebinar'
import { type ActionResult, fail, ok } from '../lib/actionResult'
import type { User, Webinar } from '../payload-types'
import { accessSelect, webinarRole } from './access'
import { runInBackground } from './background'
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
import { SKIP_MEETING_HOOK, ensureMeeting } from './meeting'
import { presetFor } from './presets'
import { listImportJobs, processRecordingImports, queueRecordingImport } from './recordings'
import { isRemoved } from './removed'
import { clearClassTokens, forgetParticipant, getParticipantToken } from './tokens'

// The live-class operations behind both the REST endpoints (src/realtime/endpoints.ts) and
// the server actions (src/actions/live.ts). Each takes the Payload request of the person
// acting (`req.user`) and returns a plain result instead of a Response, so both paths answer
// exactly the same. RealtimeKit failures become results too (realtime_busy, realtime_error,
// realtime_not_configured); any other error is thrown to the caller.

export type PublicWebinar = Pick<
  Webinar,
  'id' | 'title' | 'status' | 'startTime' | 'duration' | 'features'
>
export type RecordingState = { id: string; status: string } | null
export type LiveStatusData = {
  status: Webinar['status']
  startTime: string | null
  canJoin: boolean
}
export type JoinData = {
  authToken: string
  participantId: string
  role: 'presenter' | 'viewer'
  preset: string
  expiresOn: string
  meetingId?: string
  webinar: PublicWebinar
}

const NOT_CONFIGURED = 'Live classes are not set up yet. Please contact the admin.'

/** RealtimeKit errors as results (the same answers the REST API gave). Others: null. */
export const realtimeErrorResult = (req: PayloadRequest, err: unknown) => {
  if (err instanceof RealtimeBusyError) {
    // RealtimeKit's account-wide rate limit: tell the client to try again shortly
    req.payload.logger.warn({ err: err.message, msg: 'RealtimeKit busy (429)' })
    return fail(503, 'The live class service is busy. Please try again in a few seconds.', {
      code: 'realtime_busy',
      retryAfter: err.retryAfter,
    })
  }
  if (err instanceof RealtimeError) {
    req.payload.logger.error({ err: err.message, msg: 'RealtimeKit request failed' })
    const notConfigured = err.name === 'RealtimeNotConfiguredError'
    return fail(
      notConfigured ? 503 : 502,
      notConfigured ? err.message : 'Live class service error. Please try again.',
      { code: notConfigured ? 'realtime_not_configured' : 'realtime_error' },
    )
  }
  return null
}

const withRealtimeErrors = async <T>(
  req: PayloadRequest,
  fn: () => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> => {
  try {
    return await fn()
  } catch (err) {
    const result = realtimeErrorResult(req, err)
    if (result) return result
    throw err
  }
}

/** Only what these operations use (no description, thumbnail, audit fields) */
const webinarSelect = {
  ...accessSelect,
  title: true,
  startTime: true,
  duration: true,
  features: true,
  removedStudents: true,
  meetingId: true,
} as const

const validId = (id: unknown): number | null => {
  const n = Number(id)
  return Number.isInteger(n) && n > 0 ? n : null
}

const loadWebinar = async (req: PayloadRequest, rawId: unknown): Promise<Webinar | null> => {
  const id = validId(rawId)
  if (!id) return null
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

export const publicWebinar = (w: Webinar): PublicWebinar => ({
  id: w.id,
  title: w.title,
  status: w.status,
  startTime: w.startTime,
  duration: w.duration,
  features: w.features,
})

/** The webinar when req.user may run it (host, co-host, course staff, admin). */
const requireStaff = async (
  req: PayloadRequest,
  id: unknown,
): Promise<{ ok: false; failure: ReturnType<typeof fail> } | { ok: true; webinar: Webinar }> => {
  if (!req.user) return { ok: false, failure: fail(401, 'Please log in.') }
  const webinar = await loadWebinar(req, id)
  if (!webinar) return { ok: false, failure: fail(404, 'Webinar not found.') }
  if (!(await webinarRole(req, webinar)).presenter) {
    return { ok: false, failure: fail(403, 'Only the host, co-hosts or an admin can do this.') }
  }
  return { ok: true, webinar }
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

/** A participant token for the live room (reused until near expiry). */
export const joinWebinar = (req: PayloadRequest, id: unknown): Promise<ActionResult<JoinData>> =>
  withRealtimeErrors(req, async () => {
    const user = req.user as User | null
    if (!user) return fail(401, 'Please log in.')
    const webinar = await loadWebinar(req, id)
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
          details: { webinar: publicWebinar(webinar) },
        },
      )
    }
    if (!isRealtimeConfigured()) {
      return fail(503, NOT_CONFIGURED, { code: 'realtime_not_configured' })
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
    return ok({
      authToken: token,
      participantId,
      role: isPresenter ? ('presenter' as const) : ('viewer' as const),
      preset,
      expiresOn: expiresOn.toISOString(),
      // Only staff may see the meeting id (same rule as the field)
      ...(isPresenter ? { meetingId } : {}),
      webinar: publicWebinar(webinar),
    })
  })

/* ---------------- live status (waiting room polling) ---------------- */

/**
 * Cheap status for the waiting room: same access rules as the live page, one indexed read,
 * no RealtimeKit call, no writes. Students who cannot see the class (no access, or a draft)
 * get 403.
 */
export const getLiveStatus = async (
  req: PayloadRequest,
  rawId: unknown,
): Promise<ActionResult<LiveStatusData>> => {
  const user = req.user as User | null
  if (!user) return fail(401, 'Please log in.')
  const id = validId(rawId)
  if (!id) return fail(404, 'Webinar not found.')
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
  return ok({ status, startTime: webinar.startTime ?? null, canJoin })
}

/* ---------------- start / end ---------------- */

/**
 * Staff: scheduled/live -> live, meeting opened. Draft -> 409 (schedule it first);
 * ended -> 409 unless `restart`; cancelled -> 409.
 */
export const startWebinar = (
  req: PayloadRequest,
  id: unknown,
  opts: { restart?: boolean } = {},
): Promise<ActionResult<{ ok: true; webinar: PublicWebinar }>> =>
  withRealtimeErrors(req, async () => {
    const staff = await requireStaff(req, id)
    if (staff.ok === false) return staff.failure
    const { webinar } = staff
    if (webinar.status === 'cancelled')
      return fail(409, 'This class was cancelled.', { code: 'cancelled' })
    if (webinar.status === 'draft') {
      return fail(409, 'This class is still a draft. Schedule it first, then start it.', {
        code: 'draft',
      })
    }
    if (webinar.status === 'ended' && opts.restart !== true) {
      return fail(409, 'This class has ended. Send { "restart": true } to open it again.', {
        code: 'ended',
      })
    }
    if (!isRealtimeConfigured()) {
      return fail(503, NOT_CONFIGURED, { code: 'realtime_not_configured' })
    }
    const meetingId = await ensureMeeting(req, webinar)
    await setMeetingStatus(meetingId, 'ACTIVE')
    // Restart: tokens from the last run are not reused (the next join refreshes them)
    if (webinar.status === 'ended') await clearClassTokens(req, webinar.id)
    const updated = await setStatus(req, webinar.id, 'live')
    return ok({ ok: true as const, webinar: publicWebinar(updated as Webinar) })
  })

/** Staff: stops recording, closes the meeting, status -> ended (only live or ended). */
export const endWebinarAsStaff = (
  req: PayloadRequest,
  id: unknown,
): Promise<ActionResult<{ ok: true; webinar: PublicWebinar; warnings: string[] }>> =>
  withRealtimeErrors(req, async () => {
    const staff = await requireStaff(req, id)
    if (staff.ok === false) return staff.failure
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
    return ok({ ok: true as const, webinar: publicWebinar(updated as Webinar), warnings })
  })

/**
 * Stops the recording, closes the meeting (removes everyone) and marks the class ended.
 * Server step (no access check): also used when an admin removes a teacher.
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

/** Staff: remove a student from the live room (join refuses them) or let them back in. */
export const setStudentRemoved = (
  req: PayloadRequest,
  id: unknown,
  args: { userId?: unknown; allow?: unknown },
): Promise<
  ActionResult<{
    ok: true
    removedStudents: NonNullable<Webinar['removedStudents']>
    warnings: string[]
  }>
> =>
  withRealtimeErrors(req, async () => {
    const staff = await requireStaff(req, id)
    if (staff.ok === false) return staff.failure
    const { webinar } = staff
    const userId = Number(args?.userId)
    if (!Number.isInteger(userId) || userId <= 0) return fail(400, 'userId is required.')
    const allow = args?.allow === true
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
    const next = allow ? current.filter((v) => v !== userId) : [...new Set([...current, userId])]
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
    return ok({
      ok: true as const,
      removedStudents: (updated as Webinar).removedStudents ?? [],
      warnings,
    })
  })

/* ---------------- recording ---------------- */

/** Staff: the active recording (if any) and the recording copy jobs of the class. */
export const getRecordingState = (
  req: PayloadRequest,
  id: unknown,
): Promise<
  ActionResult<{ recording: RecordingState; imports: Awaited<ReturnType<typeof listImportJobs>> }>
> =>
  withRealtimeErrors(req, async () => {
    const staff = await requireStaff(req, id)
    if (staff.ok === false) return staff.failure
    const { webinar } = staff
    const imports = await listImportJobs(req.payload, webinar.id)
    if (!webinar.meetingId || !isRealtimeConfigured()) return ok({ recording: null, imports })
    const active = await getActiveRecording(webinar.meetingId)
    return ok({
      recording: active ? { id: active.id, status: active.status } : null,
      imports,
    })
  })

/** Staff: start or stop recording a live class. */
export const controlRecording = (
  req: PayloadRequest,
  id: unknown,
  action: unknown,
): Promise<ActionResult<{ recording: RecordingState }>> =>
  withRealtimeErrors(req, async () => {
    const staff = await requireStaff(req, id)
    if (staff.ok === false) return staff.failure
    const { webinar } = staff
    if (action !== 'start' && action !== 'stop')
      return fail(400, 'action must be "start" or "stop".')
    if (!isRealtimeConfigured()) {
      return fail(503, 'Live classes are not set up yet.', { code: 'realtime_not_configured' })
    }
    if (webinar.status !== 'live') return fail(409, 'Recording only works while the class is live.')
    const meetingId = await ensureMeeting(req, webinar)
    const active = await getActiveRecording(meetingId)
    if (action === 'start') {
      if (active) return ok({ recording: { id: active.id, status: active.status } })
      const rec = await startRecording(meetingId, `webinar-${webinar.id}`)
      return ok({ recording: { id: rec.id, status: rec.status } })
    }
    if (!active) return ok({ recording: null })
    const rec = await stopRecording(active.id)
    return ok({ recording: { id: rec?.id ?? active.id, status: rec?.status ?? 'UPLOADING' } })
  })

/** Staff: queue + copy finished recordings that are missing. */
export const syncRecordings = (
  req: PayloadRequest,
  id: unknown,
): Promise<
  ActionResult<{
    results: { id: string; status: string; [k: string]: unknown }[]
    background: boolean
  }>
> =>
  withRealtimeErrors(req, async () => {
    const staff = await requireStaff(req, id)
    if (staff.ok === false) return staff.failure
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
    return ok({ results, background: mode === 'background' })
  })
