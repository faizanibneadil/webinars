import type { CollectionConfig } from 'payload'

import { anyone } from '@/access/anyone'
import { isAdminField } from '@/access/isAdminField'
import { isAdminOrSelf } from '@/access/isAdminOrSelf'
import { checkIsAdmin } from '@/access/utilities'
import { trashOrAdminDelete } from '@/access/trashOrAdminDelete'
import { removeTeacherEndpoint } from '@/endpoints/removeTeacher'
import { trashForAdminsOnly } from '@/hooks/trashForAdminsOnly'
import { NAME_MAX_LENGTH, SESSION_SECONDS } from '@/lib/authRules'

import { canTrashUser } from './access/canTrashUser'
import { checkBeforeTrash } from './hooks/checkBeforeTrash'
import { deleteOwnNotes } from './hooks/deleteOwnNotes'
import { enforceRoles } from './hooks/enforceRoles'
import { keepLastAdmin } from './hooks/keepLastAdmin'
import { keepUsersWithAttendance } from './hooks/keepUsersWithAttendance'
import { loginErrors } from './hooks/loginErrors'
import { settleFirstAdmin } from './hooks/settleFirstAdmin'

const isProduction = process.env.NODE_ENV === 'production'

export const Users: CollectionConfig = {
  slug: 'users',
  // A trashed account cannot log in, and its username stays taken
  trash: true,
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
    delete: trashOrAdminDelete(canTrashUser),
  },
  auth: {
    // Log in with username + password only; email login is turned off
    loginWithUsername: {
      allowEmailLogin: false,
      requireEmail: false,
    },
    // Payload's per-account lockout (5 wrong passwords -> locked 10 min) let anyone lock a
    // teacher out right before class. Guessing is limited per IP in the Worker instead
    // (custom-worker.ts + src/lib/loginRateLimit.ts).
    maxLoginAttempts: 0,
    // Stay logged in for 7 days (Payload's default is 2 hours, with no refresh in the UI)
    tokenExpiration: SESSION_SECONDS,
    cookies: {
      // HTTPS only in production (local dev runs on http://localhost)
      secure: isProduction,
      sameSite: 'Lax',
    },
  },
  fields: [
    // Username (and optional email) added by auth
    {
      name: 'name',
      type: 'text',
      maxLength: NAME_MAX_LENGTH,
    },
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'student',
      saveToJWT: true,
      index: true,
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
      index: true,
      options: [
        { label: 'Not requested', value: 'none' },
        { label: 'Pending approval', value: 'pending' },
        { label: 'Approved', value: 'approved' },
        { label: 'Rejected', value: 'rejected' },
        { label: 'Access removed', value: 'removed' },
      ],
      admin: {
        position: 'sidebar',
        description:
          'Approve to make this user a teacher. Reject to keep them a student. A rejected or removed user can only ask again after you set this back to "Not requested".',
      },
    },
    {
      name: 'teacherRequestedAt',
      label: 'Asked to teach at',
      type: 'date',
      index: true,
      admin: {
        position: 'sidebar',
        readOnly: true,
        date: { pickerAppearance: 'dayAndTime' },
        description: 'Set when the person asks for teacher access. Orders the waiting list.',
      },
    },
  ],
  endpoints: [removeTeacherEndpoint],
  hooks: {
    beforeOperation: [trashForAdminsOnly],
    beforeChange: [checkBeforeTrash, enforceRoles],
    afterChange: [settleFirstAdmin],
    afterError: [loginErrors],
    beforeDelete: [keepLastAdmin, keepUsersWithAttendance, deleteOwnNotes],
  },
  versions: false,
}
