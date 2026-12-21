import type { Access } from 'payload'

import { checkIsAdmin } from '@/access/utilities'
import { getAccessScope } from '@/utilities/getAccessScope'
import { webinarStaffWhereAt } from '@/utilities/webinarStaffWhereAt'

/** A student sees their own rows, staff the rows of their classes; only for classes that track attendance */
export const canReadAttendance: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  // Staff rules go through the webinar relationship (a join): no webinar id list to load
  const staff = webinarStaffWhereAt(await getAccessScope(req, req.user), 'webinar')
  return {
    and: [
      { 'webinar.features.attendance': { equals: true } },
      { or: [{ student: { equals: req.user.id } }, ...(staff ? [staff] : [])] },
    ],
  }
}
