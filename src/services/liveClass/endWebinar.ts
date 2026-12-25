import type { PayloadRequest } from 'payload'

import type { Webinar } from '@/payload-types'
import { type ActionError, type ActionResult, fail, ok } from '@/lib/actionResult'
import { LIVE_STATUS_STEP } from '@/collections/Webinars/hooks/protectLiveStatus'
import { SKIP_MEETING_HOOK } from '@/lib/realtimekit/ensureMeeting'
import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { RealtimeError } from '@/lib/realtimekit/api/errors'
import { getActiveRecording, stopRecording } from '@/lib/realtimekit/api/recordings'
import { setMeetingStatus } from '@/lib/realtimekit/api/meetings'
import { clearClassTokens } from '@/lib/realtimekit/clearClassTokens'
import { realtimeErrorResult } from './realtimeErrors'

export const setStatus = (req: PayloadRequest, id: number, status: Webinar['status']) =>
  req.payload.update({
    collection: 'webinars',
    id,
    data: { status },
    overrideAccess: true,
    depth: 0,
    context: { [SKIP_MEETING_HOOK]: true, [LIVE_STATUS_STEP]: true },
    req,
  })

/** The class goes on, so whoever pressed End must know what already changed and what to do. */
const roomNotClosed = (
  req: PayloadRequest,
  err: unknown,
  recordingStopped: boolean,
): ActionError => {
  let failure = realtimeErrorResult(req, err)
  if (!failure) {
    req.payload.logger.error({ err: String(err), msg: 'Could not reach RealtimeKit' })
    failure = fail(502, 'Could not reach the live class service. Please try again.')
  }
  const state = recordingStopped
    ? 'The class is still live, but its recording has stopped.'
    : 'The class is still live.'
  return {
    ...failure,
    error: `${failure.error} ${state} If this keeps happening, an admin can end it from the class page.`,
    code: 'room_not_closed',
  }
}

/**
 * Stops the recording, closes the meeting (removes everyone) and marks the class ended.
 * When the meeting cannot be closed it fails and the class stays live, so it can be ended
 * again; `force` marks it ended all the same.
 * Server step (no access check): also used when an admin removes a teacher.
 */
export const endWebinar = async (
  req: PayloadRequest,
  webinar: Webinar,
  { force = false }: { force?: boolean } = {},
): Promise<ActionResult<{ updated: Webinar; warnings: string[] }>> => {
  const warnings: string[] = []
  let recordingStopped = false
  if (webinar.meetingId && isRealtimeConfigured()) {
    try {
      const active = await getActiveRecording(webinar.meetingId)
      if (active) {
        await stopRecording(active.id)
        recordingStopped = true
      }
    } catch (err) {
      warnings.push(`Could not stop recording: ${String(err)}`)
    }
    try {
      // Removes everyone and blocks new joins; start() opens it again
      await setMeetingStatus(webinar.meetingId, 'INACTIVE')
    } catch (err) {
      // A meeting RealtimeKit no longer has is already closed
      if (!(err instanceof RealtimeError && err.status === 404)) {
        if (!force) return roomNotClosed(req, err, recordingStopped)
        warnings.push(`Could not close meeting: ${String(err)}`)
      }
    }
  }
  // Stored participant tokens are not reused after the class ends
  await clearClassTokens(req, webinar.id).catch((err: unknown) =>
    warnings.push(`Could not clear tokens: ${String(err)}`),
  )
  for (const w of warnings) req.payload.logger.warn(w)
  const updated = await setStatus(req, webinar.id, 'ended')
  return ok({ updated, warnings })
}
