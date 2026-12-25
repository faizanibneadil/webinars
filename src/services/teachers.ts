import type { PayloadRequest } from 'payload'

import { checkIsAdmin } from '@/access/utilities'
import { type ActionResult, fail, ok } from '../lib/actionResult'
import { activeHostedWhere } from '@/utilities/activeHostedWhere'
import type { User, Webinar } from '../payload-types'
import { SKIP_MEETING_HOOK } from '@/lib/realtimekit/ensureMeeting'
import { endWebinar } from './liveClass/endWebinar'

// Admin: take teacher access away from someone. Used by
// POST /api/users/:id/remove-teacher (src/endpoints/removeTeacher.ts) and the
// removeTeacher server action.
//
// The person becomes a student with teacherStatus "removed". With classes "cancel", their
// live classes are ended (everyone leaves the room) and their scheduled classes are
// cancelled, so students are never sent into a class with no one to run it. Drafts stay
// (students can't see them). Classes they only co-host keep their own host.

export type RemoveTeacherData = {
  ok: true
  user: Pick<User, 'id' | 'role' | 'teacherStatus'>
  ended: number
  cancelled: number
}

export const removeTeacherAccess = async (
  req: PayloadRequest,
  rawId: unknown,
  opts: { classes?: unknown } = {},
): Promise<ActionResult<RemoveTeacherData>> => {
  if (!req.user) return fail(401, 'Please log in.')
  if (!checkIsAdmin(req.user)) return fail(403, 'Only an admin can do this.')
  const id = Number(rawId)
  if (!Number.isInteger(id) || id <= 0) return fail(404, 'Unknown user.')
  const cancelClasses = opts?.classes === 'cancel'

  const target = await req.payload
    .findByID({ collection: 'users', id, depth: 0, overrideAccess: true, req })
    .catch((): null => null)
  if (!target) return fail(404, 'Unknown user.')
  if (target.role === 'admin') return fail(400, 'Admins are not teachers here.')

  let ended = 0
  let cancelled = 0
  const stillLive: string[] = []
  if (cancelClasses) {
    const { docs } = await req.payload.find({
      collection: 'webinars',
      where: activeHostedWhere([id]),
      limit: 500,
      depth: 0,
      overrideAccess: true,
      req,
    })
    for (const w of docs as Webinar[]) {
      if (w.status === 'live') {
        if ((await endWebinar(req, w)).ok) ended++
        else stillLive.push(`“${w.title}”`)
      } else {
        await req.payload.update({
          collection: 'webinars',
          id: w.id,
          data: { status: 'cancelled' },
          depth: 0,
          overrideAccess: true,
          context: { [SKIP_MEETING_HOOK]: true },
          req,
        })
        cancelled++
      }
    }
  }
  // A room is still open: the teacher keeps their access until its class is ended
  if (stillLive.length) {
    const others = ended + cancelled ? ' Their other classes were ended or cancelled.' : ''
    return fail(
      502,
      `Could not end ${stillLive.join(', ')}, so this teacher keeps their access.${others} Try again, or end it from its class page first.`,
      { code: 'room_not_closed' },
    )
  }
  // Then the access. (Classes first: a class can only be saved while its host is a teacher.)
  const user = await req.payload.update({
    collection: 'users',
    id,
    data: { teacherStatus: 'removed' },
    depth: 0,
    overrideAccess: false,
    user: req.user,
    req,
  })

  return ok({
    ok: true as const,
    user: { id: user.id, role: user.role, teacherStatus: user.teacherStatus },
    ended,
    cancelled,
  })
}
