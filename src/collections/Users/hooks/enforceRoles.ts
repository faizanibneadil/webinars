import type { CollectionBeforeChangeHook } from 'payload'
import { ValidationError } from 'payload'

import { checkIsAdmin, type Role, type TeacherStatus } from '@/access/utilities'
import { PASSWORD_MIN_LENGTH } from '@/lib/authRules'
import { USERNAME_HINT, USERNAME_PATTERN } from '@/lib/username'

import { hasOtherAdmin } from '../utilities/hasOtherAdmin'
import { isFirstRegister } from '../utilities/isFirstRegister'

/**
 * Enforces the role + teacher-approval rules on every create/update.
 *
 * - The first admin only comes from the admin panel's "create first user" screen
 *   (POST /api/users/first-register, which Payload only allows on an empty DB)
 *   or from server code (seed/script with `context.allowRoleChange`).
 *   A normal public sign-up is ALWAYS a student, even on an empty DB.
 * - Everyone else signs up as a student (active immediately).
 * - Non-admins can only ask to become a teacher: teacherStatus none -> pending.
 *   This covers "sign up as teacher" (create with pending) and a student's later
 *   upgrade request (update to pending). Their role never changes by themselves.
 *   After a rejection they cannot ask again; an admin must reset the status to "none" first.
 * - Only an admin (or server code passing `context.allowRoleChange`) can approve/reject or change a role:
 *   approving makes the user a teacher, rejecting keeps/makes them a student,
 *   and picking role "teacher" directly counts as an approval.
 */
export const enforceRoles: CollectionBeforeChangeHook = async ({
  context,
  data,
  originalDoc,
  operation,
  req,
}) => {
  const prevRole: Role | undefined = originalDoc?.role
  const prevStatus: TeacherStatus | undefined = originalDoc?.teacherStatus

  if (operation === 'create' && isFirstRegister(req)) {
    const { totalDocs } = await req.payload.count({
      collection: 'users',
      overrideAccess: true,
      req,
    })
    if (totalDocs === 0) {
      data.role = 'admin'
      data.teacherStatus = 'none'
      // Checked again after the insert (settleFirstAdmin), in case two first-register calls raced
      return data
    }
  }

  // Server code (seeds, scripts) can pass `context: { allowRoleChange: true }` to act as an admin
  const actsAsAdmin = checkIsAdmin(req.user) || context?.allowRoleChange === true

  if (!actsAsAdmin) {
    // Public sign-up / self edit: keep usernames simple (admins may pick anything)
    if (typeof data.username === 'string' && data.username !== originalDoc?.username) {
      const username = data.username.trim().toLowerCase()
      if (!USERNAME_PATTERN.test(username)) {
        throw new ValidationError({
          collection: 'users',
          errors: [{ path: 'username', message: USERNAME_HINT }],
          req,
        })
      }
    }
    // Password length is checked here too, not only in the browser
    if (typeof data.password === 'string' && data.password.length < PASSWORD_MIN_LENGTH) {
      throw new ValidationError({
        collection: 'users',
        errors: [{ path: 'password', message: `Use at least ${PASSWORD_MIN_LENGTH} characters.` }],
        req,
      })
    }
    // Email isn't used yet (no verification), so people can't set or reserve one themselves
    if ('email' in data) {
      if (originalDoc?.email) data.email = originalDoc.email
      else delete data.email
    }
    const baseStatus: TeacherStatus = prevStatus ?? 'none'
    // Only a fresh request (none -> pending). Rejected/removed users wait for an admin reset.
    const wantsTeacher = data.teacherStatus === 'pending' && baseStatus === 'none'
    data.role = prevRole ?? 'student'
    data.teacherStatus = wantsTeacher ? 'pending' : baseStatus
    // The request time is set here only (people can't move themselves in the queue)
    data.teacherRequestedAt = wantsTeacher
      ? new Date().toISOString()
      : (originalDoc?.teacherRequestedAt ?? null)
    return data
  }

  // Admin: role and status follow each other
  const role: Role = data.role ?? prevRole ?? 'student'
  const status: TeacherStatus = data.teacherStatus ?? prevStatus ?? 'none'

  // Never let a person remove the last admin (admin panel lockout)
  if (operation === 'update' && prevRole === 'admin' && role !== 'admin' && req.user) {
    if (!(await hasOtherAdmin(req, originalDoc.id))) {
      throw new ValidationError({
        collection: 'users',
        errors: [
          { path: 'role', message: 'At least one admin is required. Make another admin first.' },
        ],
        req,
      })
    }
  }

  if (role !== 'admin') {
    const statusChanged = data.teacherStatus !== undefined && status !== prevStatus
    const roleChanged = data.role !== undefined && role !== prevRole

    if (roleChanged && (operation === 'create' ? role === 'teacher' : true)) {
      if (role === 'teacher') data.teacherStatus = 'approved'
      // A teacher turned back into a student had their access removed
      else if (status === 'approved')
        data.teacherStatus = prevRole === 'teacher' ? 'removed' : 'none'
    } else if (statusChanged) {
      data.role = status === 'approved' ? 'teacher' : 'student'
    }
  }

  // Keep the request time in step with the status: set when someone starts waiting
  const finalStatus: TeacherStatus = data.teacherStatus ?? prevStatus ?? 'none'
  if (finalStatus === 'pending' && prevStatus !== 'pending' && !data.teacherRequestedAt) {
    data.teacherRequestedAt = new Date().toISOString()
  }
  return data
}
