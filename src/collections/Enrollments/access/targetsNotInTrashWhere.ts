import type { Where } from 'payload'

import { notInTrashWhere } from '@/utilities/notInTrashWhere'
import { throughRelation } from '@/utilities/throughRelation'

/**
 * Enrollments whose student, class and course are not in the trash. The enrollment itself stays
 * untouched when one of them is trashed, so a restore brings everything back as it was.
 */
export const targetsNotInTrashWhere = (): Where => ({
  and: ['student', 'webinar', 'course'].map((field) => throughRelation(notInTrashWhere, field)),
})
