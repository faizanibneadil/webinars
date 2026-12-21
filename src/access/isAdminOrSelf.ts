import type { Access, Where } from 'payload'

import { checkIsAdmin } from './utilities'

/** Admins see every user; everyone else only their own account. */
export const isAdminOrSelf: Access = ({ req: { user } }) => {
  if (!user) return false
  if (checkIsAdmin(user)) return true
  return { id: { equals: user.id } } as Where
}
