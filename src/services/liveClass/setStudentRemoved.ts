import type { PayloadRequest } from 'payload'

import { type ActionResult, fail, ok } from '@/lib/actionResult'
import type { User, Webinar } from '@/payload-types'
import { withRealtimeErrors } from './realtimeErrors'
import { requireStaff } from './requireStaff'
import { canManageWebinar } from '@/utilities/canManageWebinar'
import { SKIP_MEETING_HOOK } from '@/lib/realtimekit/ensureMeeting'
import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { removeParticipant } from '@/lib/realtimekit/api/participants'
import { forgetParticipant } from '@/lib/realtimekit/participantTokens'

/** Staff: remove a student from the live room (join refuses them) or let them back in. */
export const setStudentRemoved = (
  req: PayloadRequest,
  id: unknown,
  args: { userId?: unknown; allow?: unknown },
): Promise<
  ActionResult<{
    ok: true
    removedStudents: NonNullable<Webinar['removedStudents']>
    warnings: string[]
  }>
> =>
  withRealtimeErrors(req, async () => {
    const staff = await requireStaff(req, id)
    if (staff.ok === false) return staff.failure
    const { webinar } = staff
    const userId = Number(args?.userId)
    if (!Number.isInteger(userId) || userId <= 0) return fail(400, 'userId is required.')
    const allow = args?.allow === true
    // Teachers of the class cannot be removed
    if (!allow) {
      const target = await req.payload
        .findByID({ collection: 'users', id: userId, depth: 0, overrideAccess: true, req })
        .catch((): null => null)
      if (!target) return fail(404, 'User not found.')
      if (await canManageWebinar(req, webinar.id, target as User)) {
        return fail(409, 'Teachers of this class cannot be removed.', { code: 'staff' })
      }
    }
    const current = (webinar.removedStudents ?? []).map((s) =>
      typeof s === 'object' && s !== null ? s.id : s,
    ) as number[]
    const next = allow ? current.filter((v) => v !== userId) : [...new Set([...current, userId])]
    const updated = await req.payload.update({
      collection: 'webinars',
      id: webinar.id,
      data: { removedStudents: next },
      overrideAccess: true,
      depth: 0,
      context: { [SKIP_MEETING_HOOK]: true },
      req,
    })
    const warnings: string[] = []
    // Revoke their tokens so an old token cannot bring them back
    if (!allow && webinar.meetingId && isRealtimeConfigured()) {
      try {
        await removeParticipant(webinar.meetingId, String(userId))
      } catch (err) {
        warnings.push(`Could not remove participant: ${String(err)}`)
      }
    }
    // Never hand a stored token to a removed student (join also refuses them first)
    if (!allow) {
      await forgetParticipant(req, webinar.id, userId).catch((err: unknown) =>
        warnings.push(`Could not forget participant token: ${String(err)}`),
      )
    }
    for (const w of warnings) req.payload.logger.warn(w)
    return ok({
      ok: true as const,
      removedStudents: (updated as Webinar).removedStudents ?? [],
      warnings,
    })
  })
