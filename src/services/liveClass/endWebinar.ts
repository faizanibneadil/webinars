import type { PayloadRequest } from 'payload'

import type { Webinar } from '@/payload-types'
import { SKIP_MEETING_HOOK } from '@/lib/realtimekit/ensureMeeting'
import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { getActiveRecording, stopRecording } from '@/lib/realtimekit/api/recordings'
import { setMeetingStatus } from '@/lib/realtimekit/api/meetings'
import { clearClassTokens } from '@/lib/realtimekit/participantTokens'

export const setStatus = (req: PayloadRequest, id: number, status: Webinar['status']) =>
  req.payload.update({
    collection: 'webinars',
    id,
    data: { status },
    overrideAccess: true,
    depth: 0,
    context: { [SKIP_MEETING_HOOK]: true },
    req,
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
