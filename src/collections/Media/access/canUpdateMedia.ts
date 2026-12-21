import type { Access } from 'payload'

import { checkIsAdmin } from '@/access/utilities'
import { getAccessScope } from '@/utilities/getAccessScope'
import { webinarStaffWhereAt } from '@/utilities/webinarStaffWhereAt'

/** Owner, or staff of the linked webinar (e.g. to toggle "Show to students") */
export const canUpdateMedia: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  const staff = webinarStaffWhereAt(await getAccessScope(req, req.user), 'webinar')
  return { or: [{ owner: { equals: req.user.id } }, ...(staff ? [staff] : [])] }
}
