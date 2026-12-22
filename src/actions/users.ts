'use server'

import { type ActionResult, fail, ok } from '@/lib/actionResult'
import type { User } from '@/payload-types'
import { moveToTrash } from '@/utilities/moveToTrash'
import { type RemoveTeacherData, removeTeacherAccess } from '@/services/teachers'

import { runAction, validId } from './context'

type TeacherStatus = User['teacherStatus']
const STATUSES: TeacherStatus[] = ['none', 'pending', 'approved', 'rejected', 'removed']

type UserStatus = Pick<User, 'id' | 'role' | 'teacherStatus'>

const statusOf = (u: User): UserStatus => ({
  id: u.id,
  role: u.role,
  teacherStatus: u.teacherStatus,
})

/** A student asks to become a teacher (the Users hook only allows none -> pending). */
export async function requestTeacherAccess(): Promise<ActionResult<UserStatus>> {
  return runAction(async (req) => {
    const user = await req.payload.update({
      collection: 'users',
      id: req.user.id,
      data: { teacherStatus: 'pending' },
      depth: 0,
      overrideAccess: false,
      user: req.user,
      req,
    })
    return ok(statusOf(user))
  })
}

/** A student deletes their own account: it goes to the trash and can no longer log in. */
export async function deleteMyAccount(): Promise<ActionResult<null>> {
  return runAction(async (req) => {
    await moveToTrash(req, 'users', req.user.id)
    return ok(null)
  })
}

/**
 * Admin: approve, reject or reset someone's teacher access (the same update as
 * PATCH /api/users/:id; the Users access rules and hook decide what is allowed).
 */
export async function setTeacherStatus(
  id: number,
  status: TeacherStatus,
): Promise<ActionResult<UserStatus>> {
  return runAction(async (req) => {
    const userId = validId(id)
    if (!userId) return fail(404, 'Not Found')
    if (!STATUSES.includes(status)) return fail(400, 'Unknown teacher status.')
    const user = await req.payload.update({
      collection: 'users',
      id: userId,
      data: { teacherStatus: status },
      depth: 0,
      overrideAccess: false,
      user: req.user,
      req,
    })
    return ok(statusOf(user))
  })
}

/** Admin: take teacher access away; `classes: 'cancel'` also ends/cancels their classes. */
export async function removeTeacher(
  id: number,
  classes: 'keep' | 'cancel',
): Promise<ActionResult<RemoveTeacherData>> {
  return runAction((req) => removeTeacherAccess(req, id, { classes }))
}
