import type { PayloadRequest } from 'payload'

import { type ActionResult, fail, ok } from '@/lib/actionResult'
import type { PublicWebinar } from './types'
import { withRealtimeErrors } from './realtimeErrors'
import { requireStaff } from './requireStaff'
import { publicWebinar } from './publicWebinar'
import type { Webinar } from '@/payload-types'
import { endWebinar } from './endWebinar'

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
