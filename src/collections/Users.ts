import type {
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  CollectionConfig,
  PayloadRequest,
} from 'payload'
import { APIError, ValidationError } from 'payload'

import {
  anyone,
  checkIsAdmin,
  isAdmin,
  isAdminField,
  isAdminOrSelf,
  type Role,
  type TeacherStatus,
} from '../access'
import { USERNAME_HINT, USERNAME_PATTERN } from '../lib/username'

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
const enforceRoles: CollectionBeforeChangeHook = async ({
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
    const baseStatus: TeacherStatus = prevStatus ?? 'none'
    // Only a fresh request (none -> pending). Rejected users wait for an admin reset.
    const wantsTeacher = data.teacherStatus === 'pending' && baseStatus === 'none'
    data.role = prevRole ?? 'student'
    data.teacherStatus = wantsTeacher ? 'pending' : baseStatus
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

  if (role === 'admin') return data

  const statusChanged = data.teacherStatus !== undefined && status !== prevStatus
  const roleChanged = data.role !== undefined && role !== prevRole

  if (roleChanged && (operation === 'create' ? role === 'teacher' : true)) {
    if (role === 'teacher') data.teacherStatus = 'approved'
    else if (status === 'approved') data.teacherStatus = 'none'
  } else if (statusChanged) {
    data.role = status === 'approved' ? 'teacher' : 'student'
  }
  return data
}

const isFirstRegister = (req: PayloadRequest): boolean =>
  Boolean(req.pathname?.replace(/\/+$/, '').endsWith('/users/first-register'))

/** Is there an admin other than `id`? */
const hasOtherAdmin = async (req: PayloadRequest, id: number | string): Promise<boolean> => {
  const { totalDocs } = await req.payload.count({
    collection: 'users',
    overrideAccess: true,
    req,
    where: { and: [{ role: { equals: 'admin' } }, { id: { not_equals: id } }] },
  })
  return totalDocs > 0
}

/**
 * Race guard for the first admin: if two first-register calls ran at the same time,
 * only the oldest admin stays admin; any later one is turned into a student.
 */
const settleFirstAdmin: CollectionAfterChangeHook = async ({ doc, operation, req }) => {
  if (operation !== 'create' || doc.role !== 'admin' || !isFirstRegister(req)) return doc
  const { totalDocs } = await req.payload.count({
    collection: 'users',
    overrideAccess: true,
    req,
    where: { and: [{ role: { equals: 'admin' } }, { id: { less_than: doc.id } }] },
  })
  if (totalDocs === 0) return doc
  return req.payload.update({
    collection: 'users',
    id: doc.id,
    data: { role: 'student', teacherStatus: 'none' },
    overrideAccess: true,
    context: { allowRoleChange: true },
    req,
  })
}

/** A person (logged-in admin) can't delete the last admin. Server code without a user can. */
const keepLastAdmin: CollectionBeforeDeleteHook = async ({ id, req }) => {
  if (!req.user) return
  const target = await req.payload.findByID({
    collection: 'users',
    id,
    depth: 0,
    overrideAccess: true,
    req,
  })
  if (target?.role === 'admin' && !(await hasOtherAdmin(req, id))) {
    throw new APIError('At least one admin is required. Make another admin first.', 400, null, true)
  }
}

export const Users: CollectionConfig = {
  slug: 'users',
  admin: {
    useAsTitle: 'username',
    defaultColumns: ['username', 'name', 'role', 'teacherStatus', 'createdAt'],
  },
  access: {
    // Only admins can open the admin panel for now (teachers/students get the custom UI)
    admin: ({ req: { user } }) => checkIsAdmin(user),
    // Public sign-up; the hook below forces safe role/status values
    create: anyone,
    read: isAdminOrSelf,
    update: isAdminOrSelf,
    delete: isAdmin,
  },
  auth: {
    // Log in with username + password only; email login is turned off
    loginWithUsername: {
      allowEmailLogin: false,
      requireEmail: false,
    },
  },
  fields: [
    // Username (and optional email) added by auth
    {
      name: 'name',
      type: 'text',
    },
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'student',
      saveToJWT: true,
      options: [
        { label: 'Admin', value: 'admin' },
        { label: 'Teacher', value: 'teacher' },
        { label: 'Student', value: 'student' },
      ],
      access: {
        update: isAdminField,
      },
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'teacherStatus',
      label: 'Teacher approval',
      type: 'select',
      required: true,
      defaultValue: 'none',
      saveToJWT: true,
      options: [
        { label: 'Not requested', value: 'none' },
        { label: 'Pending approval', value: 'pending' },
        { label: 'Approved', value: 'approved' },
        { label: 'Rejected', value: 'rejected' },
      ],
      admin: {
        position: 'sidebar',
        description:
          'Approve to make this user a teacher. Reject to keep them a student. A rejected user can only ask again after you set this back to "Not requested".',
      },
    },
  ],
  hooks: {
    beforeChange: [enforceRoles],
    afterChange: [settleFirstAdmin],
    beforeDelete: [keepLastAdmin],
  },
  versions: false,
}
