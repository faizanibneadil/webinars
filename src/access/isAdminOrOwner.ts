import type { Access, Where } from 'payload'

import { checkIsAdmin } from './utilities'

/** Admins see everything; other logged-in users only docs whose `field` points at them. */
export const isAdminOrOwner =
  (field = 'owner'): Access =>
  ({ req: { user } }) => {
    if (!user) return false
    if (checkIsAdmin(user)) return true
    return { [field]: { equals: user.id } } as Where
  }
