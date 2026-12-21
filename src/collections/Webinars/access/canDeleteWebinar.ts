import type { Access } from 'payload'

import { checkCanTeach, checkIsAdmin } from '@/access/utilities'

/** Only the host (or an admin) can delete. */
export const canDeleteWebinar: Access = ({ req: { user } }) => {
  if (!user) return false
  if (checkIsAdmin(user)) return true
  if (!checkCanTeach(user)) return false
  return { host: { equals: user.id } }
}
