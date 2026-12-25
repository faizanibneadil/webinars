import type { PayloadRequest } from 'payload'

import type { Webinar } from '@/payload-types'
import { LIVE_STATUS_STEP } from '@/collections/Webinars/hooks/protectLiveStatus'
import { SKIP_MEETING_HOOK } from '@/lib/realtimekit/ensureMeeting'
import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { RealtimeError } from '@/lib/realtimekit/api/errors'
import { getActiveRecording, stopRecording } from '@/lib/realtimekit/api/recordings'
import { setMeetingStatus } from '@/lib/realtimekit/api/meetings'
import { clearClassTokens } from '@/lib/realtimekit/clearClassTokens'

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

/**
 * Stops the recording, closes the meeting (removes everyone) and marks the class ended.
 * Throws when the meeting cannot be closed: the class stays live, so it can be ended again.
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
      // A meeting RealtimeKit no longer has is already closed
      if (!(err instanceof RealtimeError && err.status === 404)) throw err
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
