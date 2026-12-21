import { redirect } from 'next/navigation'

import type { User } from '@/payload-types'
import { checkCanTeach } from '@/access/utilities'
import { homePathFor } from './homePathFor'
import { requireUser } from './requireUser'

// Server helpers for the teacher dashboard (/teacher). Data is read with the user's own
// access rules (overrideAccess: false), so a teacher only ever sees what the API would show.
// Every query passes the page's shared request (getRequest), so access rules are worked out
// once per page view.

export type TeacherGate =
  | { ok: true; user: User }
  | { ok: false; user: User; reason: 'pending' | 'rejected' | 'revoked' }

/** Approved teachers and admins pass. Pending/rejected teachers get a waiting screen. */
export const requireTeacher = async (path: string): Promise<TeacherGate> => {
  const user = await requireUser(path)
  if (checkCanTeach(user)) return { ok: true, user }
  if (user.teacherStatus === 'pending') return { ok: false, user, reason: 'pending' }
  // Role "teacher" is only set on approval, so a non-approved teacher had access taken away
  if (user.role === 'teacher' || user.teacherStatus === 'removed')
    return { ok: false, user, reason: 'revoked' }
  if (user.teacherStatus === 'rejected') return { ok: false, user, reason: 'rejected' }
  redirect(homePathFor(user))
}
