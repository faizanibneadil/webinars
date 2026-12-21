import type { User } from '@/payload-types'
import { getRequest } from '@/lib/request'

/** People waiting for the admin to approve their teacher account. */
export const countTeacherRequests = async (user: User): Promise<number> => {
  const req = await getRequest(user)
  const { totalDocs } = await req.payload.count({
    collection: 'users',
    where: { teacherStatus: { equals: 'pending' } },
    req,
    overrideAccess: false,
  })
  return totalDocs
}
