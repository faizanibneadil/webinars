import type { PayloadRequest } from 'payload'

import { checkIsAdmin } from '@/access/utilities'
import { type ActionResult, fail, ok } from '@/lib/actionResult'
import type { PublicWebinar } from './types'
import { withRealtimeErrors } from './realtimeErrors'
import { requireStaff } from './requireStaff'
import { publicWebinar } from './publicWebinar'
import { endWebinar } from './endWebinar'

/**
 * Staff: stops recording, closes the meeting, status -> ended (only live or ended).
 * `force` (admins): ended even when the meeting cannot be closed.
 */
export const endWebinarAsStaff = (
  req: PayloadRequest,
  id: unknown,
  opts: { force?: boolean } = {},
): Promise<ActionResult<{ ok: true; webinar: PublicWebinar; warnings: string[] }>> =>
  withRealtimeErrors(req, async () => {
    const staff = await requireStaff(req, id)
    if (staff.ok === false) return staff.failure
    const { webinar } = staff
    if (opts.force && !checkIsAdmin(req.user)) return fail(403, 'Only an admin can do this.')
    if (webinar.status === 'cancelled')
      return fail(409, 'This class was cancelled.', { code: 'cancelled' })
    if (webinar.status === 'draft')
      return fail(409, 'This class has not started yet.', { code: 'draft' })
    // A class that never went live cannot end; cancel it instead
    if (webinar.status === 'scheduled')
      return fail(409, 'This class has not started yet. Cancel it instead.', {
        code: 'not_started',
      })
    const result = await endWebinar(req, webinar, opts)
    if (result.ok === false) return result
    const { updated, warnings } = result.data
    return ok({ ok: true as const, webinar: publicWebinar(updated), warnings })
  })
