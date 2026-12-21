import type { Where } from 'payload'

import { anyOfWhere } from './anyOfWhere'
import { courseStaffWhere } from './courseStaffWhere'
import type { AccessScope } from './getAccessScope'

/** Courses a user may see (to attend, or to ask to enroll) */
export const courseVisibleWhere = (scope: AccessScope): Where =>
  anyOfWhere(
    courseStaffWhere(scope),
    { accessMode: { in: ['all', 'enrollment'] } },
    scope.selectedCourseIds.length
      ? { and: [{ accessMode: { equals: 'selected' } }, { id: { in: scope.selectedCourseIds } }] }
      : null,
  ) as Where
