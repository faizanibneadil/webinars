import type { Where } from 'payload'

import type { User, Webinar } from '@/payload-types'
import { getRequest } from '@/lib/request'
import { checkIsAdmin } from '@/access/utilities'
import { getAccessScope } from './getAccessScope'
import { listPopulate } from './listPopulate'

/** Classes this user runs: host, co-host, or staff of the class's course (admins: all). */
export const getMyWebinars = async (
  user: User,
  opts: { courseIds?: number[]; extra?: Where; sort?: string; limit?: number } = {},
): Promise<Webinar[]> => {
  const req = await getRequest(user)
  let staff: Where | null = null
  if (!checkIsAdmin(user)) {
    // Course ids come from the (cached) access scope, not from another courses query
    const courseIds = opts.courseIds ?? (await getAccessScope(req, user)).staffCourseIds
    staff = {
      or: [
        { host: { equals: user.id } },
        { coHosts: { in: [user.id] } },
        ...(courseIds.length ? [{ course: { in: courseIds } }] : []),
      ],
    }
  }
  const parts = [staff, opts.extra].filter(Boolean) as Where[]
  const res = await req.payload.find({
    collection: 'webinars',
    where: parts.length ? { and: parts } : undefined,
    sort: opts.sort ?? 'startTime',
    limit: opts.limit ?? 300,
    depth: 1,
    pagination: false,
    populate: listPopulate,
    req,
    overrideAccess: false,
  })
  return res.docs
}
