import type { CollectionAfterChangeHook } from 'payload'
import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { ensureMeeting, SKIP_MEETING_HOOK } from '@/lib/realtimekit/ensureMeeting'

/**
 * Once a webinar is scheduled (or live), create its RealtimeKit meeting.
 * Never blocks saving: if RealtimeKit is not set up or fails, the meeting is created later
 * on the first join/start instead.
 */
export const createMeetingWhenScheduled: CollectionAfterChangeHook = async ({
  doc,
  req,
  context,
}) => {
  if (context?.[SKIP_MEETING_HOOK] || doc.meetingId || doc.deletedAt) return doc
  if (doc.status !== 'scheduled' && doc.status !== 'live') return doc
  if (!isRealtimeConfigured()) return doc
  try {
    const meetingId = await ensureMeeting(req, doc)
    return { ...doc, meetingId }
  } catch (err) {
    req.payload.logger.error({ err: String(err), webinar: doc.id, msg: 'Could not create meeting' })
    return doc
  }
}
