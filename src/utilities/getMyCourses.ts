import type { Where } from 'payload'

import type { Course, User } from '@/payload-types'
import { getRequest } from '@/lib/request'
import { checkIsAdmin } from '@/access/utilities'
import { listPopulate } from './listPopulate'

/** Courses this user teaches or co-hosts (admins: all). */
export const getMyCourses = async (user: User): Promise<Course[]> => {
  const req = await getRequest(user)
  const where: Where | undefined = checkIsAdmin(user)
    ? undefined
    : { or: [{ teacher: { equals: user.id } }, { coHosts: { in: [user.id] } }] }
  const res = await req.payload.find({
    collection: 'courses',
    where,
    sort: '-updatedAt',
    limit: 200,
    depth: 1,
    pagination: false,
    populate: listPopulate,
    req,
    overrideAccess: false,
  })
  return res.docs
}
