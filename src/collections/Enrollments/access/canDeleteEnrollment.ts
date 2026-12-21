import type { Access } from 'payload'

import { checkIsAdmin } from '@/access/utilities'

import { enrollmentStaffWhere } from './enrollmentStaffWhere'

// A student may only take back a request that is still waiting. Approved and rejected
// answers are the teacher's: deleting a rejected one would let the student ask again.
export const canDeleteEnrollment: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  return {
    or: [
      {
        and: [{ student: { equals: req.user.id } }, { status: { equals: 'pending' } }],
      },
      ...(await enrollmentStaffWhere(req)),
    ],
  }
}
