import type { Access } from 'payload'

import { checkIsAdmin } from '@/access/utilities'
import { getAccessScope } from '@/utilities/getAccessScope'
import { webinarVisibleWhere } from '@/utilities/webinarVisibleWhere'

export const canReadWebinar: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  return webinarVisibleWhere(await getAccessScope(req, req.user))
}
