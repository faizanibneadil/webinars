import type { Access } from 'payload'

import { checkIsAdmin } from '@/access/utilities'
import { isTrashAttempt } from '@/utilities/isTrashAttempt'

import { canDeleteEnrollment } from './canDeleteEnrollment'
import { enrollmentStaffWhere } from './enrollmentStaffWhere'

/** Staff of the course or webinar approve or reject requests; taking one back moves it to the trash. */
export const canUpdateEnrollment: Access = async (args) => {
  const { data, req } = args
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  if (isTrashAttempt(data)) return canDeleteEnrollment(args)
  const parts = await enrollmentStaffWhere(req)
  return parts.length ? { or: parts } : false
}
