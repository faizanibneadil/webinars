import type { Access } from 'payload'

import { checkCanTeach, checkIsAdmin } from '@/access/utilities'
import { getAccessScope } from '@/utilities/getAccessScope'
import { webinarStaffWhere } from '@/utilities/webinarStaffWhere'

/** Host, co-hosts and course staff can edit. */
export const canUpdateWebinar: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  if (!checkCanTeach(req.user)) return false
  return webinarStaffWhere(await getAccessScope(req, req.user)) ?? false
}
