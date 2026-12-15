import type { Access, FieldAccess, PayloadRequest, Where } from 'payload'

// Shared access-control helpers. Roles live on the `users` collection:
//   role:          'admin' | 'teacher' | 'student'
//   teacherStatus: 'none' | 'pending' | 'approved' | 'rejected' | 'removed'
// A teacher only gets teacher powers once an admin has approved them.

export type Role = 'admin' | 'teacher' | 'student'
export type TeacherStatus = 'none' | 'pending' | 'approved' | 'rejected' | 'removed'

type RoleUser = { id: number | string; role?: Role | null; teacherStatus?: TeacherStatus | null }

const asRoleUser = (user: unknown): RoleUser | null =>
  user && typeof user === 'object' && 'id' in user ? (user as RoleUser) : null

/* ---------- plain checks (use anywhere: hooks, routes, components) ---------- */

export const checkIsAdmin = (user: unknown): boolean => asRoleUser(user)?.role === 'admin'

export const checkIsApprovedTeacher = (user: unknown): boolean => {
  const u = asRoleUser(user)
  return u?.role === 'teacher' && u.teacherStatus === 'approved'
}

export const checkIsStudent = (user: unknown): boolean => asRoleUser(user)?.role === 'student'

/** Admin or an approved teacher: anyone allowed to run webinars. */
export const checkCanTeach = (user: unknown): boolean =>
  checkIsAdmin(user) || checkIsApprovedTeacher(user)

/* ---------- collection access functions ---------- */

export const anyone: Access = () => true

export const authenticated: Access = ({ req: { user } }) => Boolean(user)

export const isAdmin: Access = ({ req: { user } }) => checkIsAdmin(user)

export const isApprovedTeacher: Access = ({ req: { user } }) => checkIsApprovedTeacher(user)

export const isAdminOrApprovedTeacher: Access = ({ req: { user } }) => checkCanTeach(user)

/** Admins see every user; everyone else only their own account. */
export const isAdminOrSelf: Access = ({ req: { user } }) => {
  if (!user) return false
  if (checkIsAdmin(user)) return true
  return { id: { equals: user.id } } as Where
}

/** Admins see everything; other logged-in users only docs whose `field` points at them. */
export const isAdminOrOwner =
  (field = 'owner'): Access =>
  ({ req: { user } }) => {
    if (!user) return false
    if (checkIsAdmin(user)) return true
    return { [field]: { equals: user.id } } as Where
  }

/* ---------- field access functions ---------- */

export const isAdminField: FieldAccess = ({ req: { user } }) => checkIsAdmin(user)

/* ---------- misc ---------- */

export const isAdminRequest = (req: PayloadRequest): boolean => checkIsAdmin(req.user)
