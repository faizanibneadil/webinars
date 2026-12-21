import type { Where } from 'payload'

import type { AccessScope } from './getAccessScope'
import { throughRelation } from './throughRelation'
import { webinarStaffWhere } from './webinarStaffWhere'

/** Docs whose `field` points at a webinar the user runs (null: none) */
export const webinarStaffWhereAt = (scope: AccessScope, field: string): Where | null => {
  const where = webinarStaffWhere(scope)
  return where ? throughRelation(where, field) : null
}
