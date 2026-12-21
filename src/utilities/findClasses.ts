import type { Payload, Where } from 'payload'

import type { User, Webinar } from '@/payload-types'
import { andWhere } from './andWhere'
import { asUser } from './asUser'
import { listPopulate } from './listPopulate'

/** Classes the student can see (drafts are never visible to students). */
export const findClasses = async (
  payload: Payload,
  user: User,
  opts: { where?: Where | null; sort?: string; limit?: number } = {},
): Promise<Webinar[]> => {
  const res = await payload.find({
    collection: 'webinars',
    where: andWhere({ status: { not_equals: 'draft' } }, opts.where),
    sort: opts.sort ?? 'startTime',
    limit: opts.limit ?? 200,
    depth: 1,
    pagination: false,
    populate: listPopulate,
    ...(await asUser(user)),
  })
  return res.docs
}
