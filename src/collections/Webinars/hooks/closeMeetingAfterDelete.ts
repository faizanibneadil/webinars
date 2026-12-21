import type { CollectionAfterDeleteHook } from 'payload'

import { isRealtimeConfigured, setMeetingStatus } from '@/realtime/client'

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
