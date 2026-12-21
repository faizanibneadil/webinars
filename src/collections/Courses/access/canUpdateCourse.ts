import type { Access } from 'payload'

import { checkCanTeach, checkIsAdmin } from '@/access/utilities'
import { courseStaffWhere } from '@/utilities/courseStaffWhere'
import { getAccessScope } from '@/utilities/getAccessScope'

/** The course's teacher and co-hosts can edit. */
export const canUpdateCourse: Access = async ({ req }) => {
  const { user } = req
  if (!user) return false
  if (checkIsAdmin(user)) return true
  if (!checkCanTeach(user)) return false
  return courseStaffWhere(await getAccessScope(req, user)) ?? false
}
