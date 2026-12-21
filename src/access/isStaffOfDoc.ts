import type { FieldAccess } from 'payload'

import { getAccessScope } from '@/utilities/getAccessScope'
import { relId } from '@/utilities/relId'

import { checkIsAdmin } from './utilities'

/**
 * Read access for fields only staff should see (selected students, meeting id).
 * Works from the doc itself plus the cached scope, so it adds no query per doc.
 * Filtering on these fields (no doc) is admin only.
 */
export const isStaffOfDoc =
  (kind: 'course' | 'webinar'): FieldAccess =>
  async ({ req, doc }) => {
    const user = req.user
    if (!user) return false
    if (checkIsAdmin(user)) return true
    // No doc = a where/sort check on the field. Only admins may filter on it, otherwise a
    // teacher could probe other teachers' meeting ids or picked/removed students.
    if (!doc) return false
    const scope = await getAccessScope(req, user)
    if (!scope.canTeach) return false
    const me = scope.userId
    const coHosts = Array.isArray(doc.coHosts) ? doc.coHosts.map(relId) : []
    if (coHosts.includes(me)) return true
    if (kind === 'course') {
      return relId(doc.teacher) === me || scope.staffCourseIds.includes(Number(doc.id))
    }
    const course = relId(doc.course)
    return relId(doc.host) === me || (course !== null && scope.staffCourseIds.includes(course))
  }
