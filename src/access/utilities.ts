// Role checks shared by access functions, hooks, routes and components. Roles live on the
// `users` collection. A teacher only gets teacher powers once an admin has approved them.

export type Role = 'admin' | 'teacher' | 'student'
export type TeacherStatus = 'none' | 'pending' | 'approved' | 'rejected' | 'removed'

type RoleUser = { id: number | string; role?: Role | null; teacherStatus?: TeacherStatus | null }

const asRoleUser = (user: unknown): RoleUser | null =>
  user && typeof user === 'object' && 'id' in user ? (user as RoleUser) : null

export const checkIsAdmin = (user: unknown): boolean => asRoleUser(user)?.role === 'admin'

export const checkIsApprovedTeacher = (user: unknown): boolean => {
  const u = asRoleUser(user)
  return u?.role === 'teacher' && u.teacherStatus === 'approved'
}

/** Admin or an approved teacher: anyone allowed to run webinars. */
export const checkCanTeach = (user: unknown): boolean =>
  checkIsAdmin(user) || checkIsApprovedTeacher(user)
