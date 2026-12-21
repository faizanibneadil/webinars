import type { Access } from 'payload'

import { checkCanTeach, checkIsAdmin } from '@/access/utilities'

/** Only the course's teacher (or an admin) can delete. */
export const canDeleteCourse: Access = ({ req: { user } }) => {
  if (!user) return false
  if (checkIsAdmin(user)) return true
  if (!checkCanTeach(user)) return false
  return { teacher: { equals: user.id } }
}
