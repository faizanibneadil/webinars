import type { CollectionBeforeChangeHook, CollectionConfig } from 'payload'

import {
  anyone,
  checkIsAdmin,
  isAdmin,
  isAdminField,
  isAdminOrSelf,
  type Role,
  type TeacherStatus,
} from '../access'

/**
 * Enforces the role + teacher-approval rules on every create/update.
 *
 * - The very first account ever created becomes an admin.
 * - Everyone else signs up as a student (active immediately).
 * - Non-admins can only ask to become a teacher: teacherStatus none/rejected -> pending.
 *   This covers "sign up as teacher" (create with pending) and a student's later
 *   upgrade request (update to pending). Their role never changes by themselves.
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

  if (operation === 'create') {
    const { totalDocs } = await req.payload.count({ collection: 'users', overrideAccess: true, req })
    if (totalDocs === 0) {
      data.role = 'admin'
      data.teacherStatus = 'none'
      return data
    }
  }

  // Server code (seeds, scripts) can pass `context: { allowRoleChange: true }` to act as an admin
  const actsAsAdmin = checkIsAdmin(req.user) || context?.allowRoleChange === true

  if (!actsAsAdmin) {
    const baseStatus: TeacherStatus = prevStatus ?? 'none'
    const wantsTeacher =
      data.teacherStatus === 'pending' && (baseStatus === 'none' || baseStatus === 'rejected')
    data.role = prevRole ?? 'student'
    data.teacherStatus = wantsTeacher ? 'pending' : baseStatus
    return data
  }

  // Admin: role and status follow each other
  const role: Role = data.role ?? prevRole ?? 'student'
  const status: TeacherStatus = data.teacherStatus ?? prevStatus ?? 'none'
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
        description: 'Approve to make this user a teacher. Reject to keep them a student.',
      },
    },
  ],
  hooks: {
    beforeChange: [enforceRoles],
  },
  versions: false,
}
