import type { Where } from 'payload'

import type { AccessScope } from './getAccessScope'
import { recordingStudentWhere } from './recordingStudentWhere'
import { throughRelation } from './throughRelation'

/** Same as recordingStudentWhere, through the `field` relationship of another collection */
export const recordingStudentWhereAt = (scope: AccessScope, field: string): Where | null => {
  const where = recordingStudentWhere(scope)
  return where ? throughRelation(where, field) : null
}
