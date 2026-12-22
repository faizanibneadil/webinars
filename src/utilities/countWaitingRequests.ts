import type { User } from '@/payload-types'
import { getRequest } from '@/lib/request'

import { activeEnrollmentWhere } from './activeEnrollmentWhere'

/**
 * Enrollment requests waiting for this teacher: pending ones they can read, minus their
 * own requests as a student (same filter as /teacher/requests).
 */
export const countWaitingRequests = async (user: User): Promise<number> => {
  const req = await getRequest(user)
  const { totalDocs } = await req.payload.count({
    collection: 'enrollments',
    where: {
      and: [
        { status: { equals: 'pending' } },
        { student: { not_equals: user.id } },
        activeEnrollmentWhere(user),
      ],
    },
    req,
    overrideAccess: false,
  })
  return totalDocs
}
