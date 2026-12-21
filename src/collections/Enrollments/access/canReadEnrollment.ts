import type { Access } from 'payload'

import { checkIsAdmin } from '@/access/utilities'

import { enrollmentStaffWhere } from './enrollmentStaffWhere'

export const canReadEnrollment: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  return {
    or: [{ student: { equals: req.user.id } }, ...(await enrollmentStaffWhere(req))],
  }
}
