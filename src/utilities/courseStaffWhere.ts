import type { Where } from 'payload'

import { anyOfWhere } from './anyOfWhere'
import type { AccessScope } from './getAccessScope'
import { inIdsWhere } from './inIdsWhere'

/** Courses the user teaches or co-hosts (null when the user cannot teach right now) */
export const courseStaffWhere = (scope: AccessScope): Where | null =>
  scope.canTeach
    ? (anyOfWhere(
        { teacher: { equals: scope.userId } },
        inIdsWhere('id', scope.staffCourseIds),
      ) as Where)
    : null
