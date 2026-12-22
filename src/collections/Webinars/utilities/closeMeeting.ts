import type { PayloadRequest } from 'payload'

import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { setMeetingStatus } from '@/lib/realtimekit/api/meetings'

/** Closes the RealtimeKit meeting of a deleted webinar so nobody can keep using it. */
export const closeMeeting = async (req: PayloadRequest, meetingId?: string | null) => {
  if (!meetingId || !isRealtimeConfigured()) return
  await setMeetingStatus(meetingId, 'INACTIVE').catch((err) =>
    req.payload.logger.warn({
      err: String(err),
      msg: 'Could not close meeting of deleted webinar',
    }),
  )
}
