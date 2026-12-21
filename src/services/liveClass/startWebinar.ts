import type { PayloadRequest } from 'payload'

import { type ActionResult, fail, ok } from '@/lib/actionResult'
import type { PublicWebinar } from './types'
import { NOT_CONFIGURED, withRealtimeErrors } from './realtimeErrors'
import { requireStaff } from './requireStaff'
import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { ensureMeeting } from '@/lib/realtimekit/ensureMeeting'
import { setMeetingStatus } from '@/lib/realtimekit/api/meetings'
import { clearClassTokens } from '@/lib/realtimekit/participantTokens'
import { setStatus } from './endWebinar'
import { publicWebinar } from './publicWebinar'
import type { Webinar } from '@/payload-types'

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
