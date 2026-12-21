import type { PayloadRequest } from 'payload'

import { checkIsAdmin } from '@/access/utilities'
import { getAccessScope } from '@/utilities/getAccessScope'
import { relId } from '@/utilities/relId'
import type { Webinar } from '../payload-types'

// The same rules as canManageWebinar / canAccessWebinar (src/utilities), checked in
// memory against an already loaded webinar (depth 0). The access scope is built once per
// request (cached on req.context), so join / live-status cost no extra count queries.
// Keep in step with webinarStaffWhere / webinarAccessWhere; tests compare both.

export type WebinarForAccess = Pick<
  Webinar,
  'id' | 'status' | 'host' | 'coHosts' | 'course' | 'accessMode' | 'selectedStudents'
>

/** Fields loadWebinar must select for the checks below */
export const accessSelect = {
  status: true,
  host: true,
  coHosts: true,
  course: true,
  accessMode: true,
  selectedStudents: true,
} as const

const ids = (list: unknown): number[] =>
  Array.isArray(list) ? (list.map(relId).filter((v) => v !== null) as number[]) : []

export const webinarRole = async (
  req: PayloadRequest,
  webinar: WebinarForAccess,
  user: { id: number | string } | null | undefined = req.user,
): Promise<{ presenter: boolean; allowed: boolean }> => {
  if (!user) return { presenter: false, allowed: false }
  if (checkIsAdmin(user)) return { presenter: true, allowed: true }
  const scope = await getAccessScope(req, user)
  const me = scope.userId
  const course = relId(webinar.course)
  const presenter =
    scope.canTeach &&
    (relId(webinar.host) === me ||
      ids(webinar.coHosts).includes(me) ||
      (course !== null && scope.staffCourseIds.includes(course)))
  if (presenter) return { presenter, allowed: true }
  if (webinar.status === 'draft') return { presenter, allowed: false }
  const id = Number(webinar.id)
  let allowed = false
  switch (webinar.accessMode) {
    case 'all':
      allowed = true
      break
    case 'selected':
      allowed = ids(webinar.selectedStudents).includes(me)
      break
    case 'enrollment':
      allowed = scope.enrolledWebinarIds.includes(id)
      break
    case 'course':
      allowed = course !== null && scope.accessibleCourseIds.includes(course)
      break
  }
  return { presenter, allowed }
}
