import type { PayloadRequest } from 'payload'

import { checkIsAdmin } from '@/access/utilities'

import { getAccessScope } from './getAccessScope'
import { relId } from './relId'
import { toIds } from './toIds'

/** The webinar fields `webinarRights` needs (a depth-0 doc read with overrideAccess) */
export type WebinarAccessDoc = {
  id: number | string
  status?: string | null
  accessMode?: string | null
  host?: unknown
  coHosts?: unknown
  course?: unknown
  selectedStudents?: unknown
}

/**
 * Same answers as canManageWebinar / canAccessWebinar, worked out from a webinar doc that
 * is already loaded plus the cached scope: no extra query. The rules mirror
 * webinarStaffWhere / webinarAccessWhere (a test keeps them in step).
 */
export const webinarRights = async (
  req: PayloadRequest,
  doc: WebinarAccessDoc,
  user: { id: number | string } | null | undefined = req.user,
): Promise<{ manage: boolean; access: boolean }> => {
  if (!user) return { manage: false, access: false }
  if (checkIsAdmin(user)) return { manage: true, access: true }
  const scope = await getAccessScope(req, user)
  const me = scope.userId
  const course = relId(doc.course)
  const manage =
    scope.canTeach &&
    (relId(doc.host) === me ||
      toIds(doc.coHosts).includes(me) ||
      (course !== null && scope.staffCourseIds.includes(course)))
  if (manage) return { manage, access: true }
  if (doc.status === 'draft') return { manage, access: false }
  let access = false
  switch (doc.accessMode) {
    case 'all':
      access = true
      break
    case 'selected':
      access = toIds(doc.selectedStudents).includes(me)
      break
    case 'enrollment':
      access = scope.enrolledWebinarIds.includes(Number(doc.id))
      break
    case 'course':
      access = course !== null && scope.accessibleCourseIds.includes(course)
      break
  }
  return { manage, access }
}
