import type { Where } from 'payload'

import { anyOfWhere } from './anyOfWhere'
import type { AccessScope } from './getAccessScope'
import { notDraftWhere } from './notDraftWhere'
import { webinarStaffWhere } from './webinarStaffWhere'

/** Webinars the user may join (recordings have their own rule: recordingStudentWhere) */
export const webinarAccessWhere = (scope: AccessScope): Where => {
  const studentRules = anyOfWhere(
    { accessMode: { equals: 'all' } },
    scope.selectedWebinarIds.length
      ? { and: [{ accessMode: { equals: 'selected' } }, { id: { in: scope.selectedWebinarIds } }] }
      : null,
    scope.enrolledWebinarIds.length
      ? {
          and: [{ accessMode: { equals: 'enrollment' } }, { id: { in: scope.enrolledWebinarIds } }],
        }
      : null,
    scope.accessibleCourseIds.length
      ? {
          and: [
            { accessMode: { equals: 'course' } },
            { course: { in: scope.accessibleCourseIds } },
          ],
        }
      : null,
  ) as Where
  return anyOfWhere(webinarStaffWhere(scope), { and: [notDraftWhere, studentRules] }) as Where
}
