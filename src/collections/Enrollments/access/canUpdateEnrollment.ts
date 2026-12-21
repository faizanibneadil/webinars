import type { Access } from 'payload'

import { checkIsAdmin } from '@/access/utilities'

import { enrollmentStaffWhere } from './enrollmentStaffWhere'

/** Staff of the course or webinar approve or reject requests. */
export const canUpdateEnrollment: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  const parts = await enrollmentStaffWhere(req)
  return parts.length ? { or: parts } : false
}
