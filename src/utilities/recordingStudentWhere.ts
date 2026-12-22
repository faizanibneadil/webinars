import type { Where } from 'payload'

import { anyOfWhere } from './anyOfWhere'
import type { AccessScope } from './getAccessScope'
import { notDraftWhere } from './notDraftWhere'
import { notInTrashWhere } from './notInTrashWhere'

/*
 * Class recordings (media docs with a `webinar`). Staff of the webinar always see them. A
 * student additionally needs "Show to students" on the file (checked by the caller) and:
 *   - a class open to everyone (mode "all", or "course" whose course is open to all):
 *     the student must have JOINED that class (an attendance row)
 *   - a class for specific students ("selected", "enrollment" with an approved request,
 *     "course" whose course is selected/enrollment based): every student allowed in,
 *     even one who missed the class
 */

/** Webinars whose recordings this user may watch as a student (drafts and trashed ones never) */
export const recordingStudentWhere = (scope: AccessScope): Where | false => {
  const attended = scope.attendedWebinarIds
  const open = new Set(scope.openCourseIds)
  const restrictedCourses = scope.accessibleCourseIds.filter((c) => !open.has(c))
  const openCourses = scope.accessibleCourseIds.filter((c) => open.has(c))
  const rules = anyOfWhere(
    attended.length ? { and: [{ accessMode: { equals: 'all' } }, { id: { in: attended } }] } : null,
    scope.selectedWebinarIds.length
      ? { and: [{ accessMode: { equals: 'selected' } }, { id: { in: scope.selectedWebinarIds } }] }
      : null,
    scope.enrolledWebinarIds.length
      ? {
          and: [{ accessMode: { equals: 'enrollment' } }, { id: { in: scope.enrolledWebinarIds } }],
        }
      : null,
    restrictedCourses.length
      ? { and: [{ accessMode: { equals: 'course' } }, { course: { in: restrictedCourses } }] }
      : null,
    openCourses.length && attended.length
      ? {
          and: [
            { accessMode: { equals: 'course' } },
            { course: { in: openCourses } },
            { id: { in: attended } },
          ],
        }
      : null,
  )
  return rules ? { and: [notDraftWhere, notInTrashWhere, rules] } : false
}
