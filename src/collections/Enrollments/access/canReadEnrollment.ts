import type { Access } from 'payload'

import { checkIsAdmin } from '@/access/utilities'

import { enrollmentStaffWhere } from './enrollmentStaffWhere'
import { targetsNotInTrashWhere } from './targetsNotInTrashWhere'

export const canReadEnrollment: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  const staff = await enrollmentStaffWhere(req)
  return {
    or: [
      { student: { equals: req.user.id } },
      ...(staff.length ? [{ and: [{ or: staff }, targetsNotInTrashWhere()] }] : []),
    ],
  }
}
