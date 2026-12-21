import type { Access } from 'payload'

import { checkIsAdmin } from '@/access/utilities'
import { courseVisibleWhere } from '@/utilities/courseVisibleWhere'
import { getAccessScope } from '@/utilities/getAccessScope'

export const canReadCourse: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  return courseVisibleWhere(await getAccessScope(req, req.user))
}
