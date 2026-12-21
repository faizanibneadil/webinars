import { redirect } from 'next/navigation'

import { checkIsAdmin } from '@/access/utilities'
import type { User } from '@/payload-types'

import { activeHostedWhere } from './hostedClasses'
import { getRequest } from './request'
import { homePathFor, requireUser } from './session'
import { getPayloadClient, relId } from './teacher'

// Server helpers for the admin area (/manage). Admins can read every user, so these
// queries run with the admin's own access (overrideAccess: false).

/** Admins only. Everyone else goes to their own home page. */
export const requireAdmin = async (path: string): Promise<User> => {
  const user = await requireUser(path)
  if (!checkIsAdmin(user)) redirect(homePathFor(user))
  return user
}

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

/** Scheduled classes that started up to 6 hours ago still count as upcoming (teacher may start late). */
export const upcomingSince = () => new Date(Date.now() - 6 * 3600_000).toISOString()

/** Live or scheduled classes each of these people hosts (for the "remove teacher" step). */
export const countActiveHostedClasses = async (hostIds: number[]): Promise<Map<number, number>> => {
  const counts = new Map<number, number>()
  if (!hostIds.length) return counts
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'webinars',
    where: activeHostedWhere(hostIds),
    limit: 2000,
    pagination: false,
    depth: 0,
    select: { host: true },
    overrideAccess: true,
  })
  for (const w of docs) {
    const host = relId(w.host)
    if (host !== null) counts.set(host, (counts.get(host) ?? 0) + 1)
  }
  return counts
}
