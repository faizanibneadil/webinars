import type { Where } from 'payload'

import { anyOfWhere } from './anyOfWhere'
import type { AccessScope } from './getAccessScope'
import { inIdsWhere } from './inIdsWhere'

/** Webinars the user hosts, co-hosts, or that belong to a course they run (null: none) */
export const webinarStaffWhere = (scope: AccessScope): Where | null =>
  scope.canTeach
    ? (anyOfWhere(
        { host: { equals: scope.userId } },
        inIdsWhere('id', scope.coHostWebinarIds),
        inIdsWhere('course', scope.staffCourseIds),
      ) as Where)
    : null
