import type { PayloadRequest } from 'payload'

import { checkIsAdmin } from '@/access/utilities'

import { getAccessScope } from './getAccessScope'

/** Is the user the course's teacher or a co-host (or an admin)? */
export const canManageCourse = async (
  req: PayloadRequest,
  courseId: number | string,
  user: { id: number | string } | null | undefined = req.user,
): Promise<boolean> => {
  if (!user) return false
  if (checkIsAdmin(user)) return true
  const scope = await getAccessScope(req, user)
  return scope.staffCourseIds.includes(Number(courseId))
}
