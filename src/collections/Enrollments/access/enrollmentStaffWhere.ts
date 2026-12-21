import type { PayloadRequest, Where } from 'payload'

import { getAccessScope } from '@/utilities/getAccessScope'
import { webinarStaffWhereAt } from '@/utilities/webinarStaffWhereAt'

/** Enrollments for courses or webinars the logged-in user runs */
export const enrollmentStaffWhere = async (req: PayloadRequest): Promise<Where[]> => {
  const scope = await getAccessScope(req, req.user!)
  const parts: Where[] = []
  if (scope.staffCourseIds.length) parts.push({ course: { in: scope.staffCourseIds } })
  // Through the webinar relationship (a join), so no list of webinar ids is loaded
  const webinars = webinarStaffWhereAt(scope, 'webinar')
  if (webinars) parts.push(webinars)
  return parts
}
