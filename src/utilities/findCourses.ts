import type { Payload, Where } from 'payload'

import type { Course, User } from '@/payload-types'
import { andWhere } from './andWhere'
import { asUser } from './asUser'
import { listPopulate } from './listPopulate'

/** Courses the student can see (open ones, picked ones, and ones open for enrollment). */
export const findCourses = async (
  payload: Payload,
  user: User,
  opts: { where?: Where | null; limit?: number } = {},
): Promise<Course[]> => {
  const res = await payload.find({
    collection: 'courses',
    where: andWhere(opts.where),
    sort: 'title',
    limit: opts.limit ?? 200,
    depth: 1,
    pagination: false,
    populate: listPopulate,
    ...(await asUser(user)),
  })
  return res.docs
}
