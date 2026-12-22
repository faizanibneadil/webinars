import type { Access } from 'payload'

import { checkIsAdmin } from '@/access/utilities'

/** Admins can trash any account, students their own. A teacher asks an admin (they run classes). */
export const canTrashUser: Access = ({ req: { user } }) => {
  if (!user) return false
  if (checkIsAdmin(user)) return true
  return user.role === 'student' ? { id: { equals: user.id } } : false
}
