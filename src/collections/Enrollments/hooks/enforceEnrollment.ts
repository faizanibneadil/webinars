import type { CollectionBeforeChangeHook } from 'payload'

import { checkIsAdmin } from '@/access/utilities'
import { canManageCourse } from '@/utilities/canManageCourse'
import { canManageWebinar } from '@/utilities/canManageWebinar'
import { courseVisibleWhere } from '@/utilities/courseVisibleWhere'
import { fail } from '@/utilities/fail'
import { getAccessScope } from '@/utilities/getAccessScope'
import { isTrashAttempt } from '@/utilities/isTrashAttempt'
import { relId } from '@/utilities/relId'
import { webinarVisibleWhere } from '@/utilities/webinarVisibleWhere'

import { assertNoActiveEnrollment } from '../utilities/assertNoActiveEnrollment'

export const enforceEnrollment: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  const isAdmin = checkIsAdmin(req.user)

  if (operation === 'update') {
    // Who and what an enrollment is for never changes (except by an admin)
    if (!isAdmin && originalDoc) {
      data.student = relId(originalDoc.student)
      data.course = relId(originalDoc.course)
      data.webinar = relId(originalDoc.webinar)
      // Students may trash their own request, but never answer it on the way
      if (isTrashAttempt(data)) data.status = originalDoc.status
    }
    if (originalDoc?.deletedAt && data.deletedAt === null) {
      await assertNoActiveEnrollment(req, { ...originalDoc, ...data })
    }
    return data
  }

  const course = relId(data.course)
  const webinar = relId(data.webinar)
  if (Boolean(course) === Boolean(webinar)) {
    fail(req, 'enrollments', 'course', 'Choose either a course or a webinar.')
  }

  if (!isAdmin && req.user) {
    const isStaff = course
      ? await canManageCourse(req, course)
      : await canManageWebinar(req, webinar!)
    if (!isStaff) {
      // A student asking for themselves: only pending, only for enrollment-mode targets they can see
      data.student = req.user.id
      data.status = 'pending'
      const scope = await getAccessScope(req, req.user)
      const open = course
        ? await req.payload.count({
            collection: 'courses',
            where: {
              and: [
                { id: { equals: course } },
                { accessMode: { equals: 'enrollment' } },
                courseVisibleWhere(scope),
              ],
            },
            overrideAccess: true,
            req,
          })
        : await req.payload.count({
            collection: 'webinars',
            where: {
              and: [
                { id: { equals: webinar } },
                { accessMode: { equals: 'enrollment' } },
                // No requests for classes that are over or cancelled
                { status: { in: ['scheduled', 'live'] } },
                webinarVisibleWhere(scope),
              ],
            },
            overrideAccess: true,
            req,
          })
      if (!open.totalDocs) {
        fail(req, 'enrollments', course ? 'course' : 'webinar', 'This is not open for enrollment.')
      }
    }
  }

  const student = relId(data.student)
  if (!student) fail(req, 'enrollments', 'student', 'A student is required.')

  await assertNoActiveEnrollment(req, { student, course, webinar })
  return data
}
