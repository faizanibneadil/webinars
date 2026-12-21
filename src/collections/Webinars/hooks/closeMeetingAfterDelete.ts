import type { CollectionAfterDeleteHook } from 'payload'
import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { setMeetingStatus } from '@/lib/realtimekit/api/meetings'

/** Close the RealtimeKit meeting of a deleted webinar so nobody can keep using it. */
export const closeMeetingAfterDelete: CollectionAfterDeleteHook = async ({ doc, req }) => {
  if (!doc?.meetingId || !isRealtimeConfigured()) return
  await setMeetingStatus(doc.meetingId, 'INACTIVE').catch((err) =>
    req.payload.logger.warn({
      err: String(err),
      msg: 'Could not close meeting of deleted webinar',
    }),
  )
}
