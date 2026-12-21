import { redirect } from 'next/navigation'

import type { User } from '@/payload-types'
import { checkIsAdmin } from '@/access/utilities'
import { homePathFor } from './homePathFor'
import { requireUser } from './requireUser'

// Server helpers for the admin area (/manage). Admins can read every user, so these
// queries run with the admin's own access (overrideAccess: false).

/** Admins only. Everyone else goes to their own home page. */
export const requireAdmin = async (path: string): Promise<User> => {
  const user = await requireUser(path)
  if (!checkIsAdmin(user)) redirect(homePathFor(user))
  return user
}
