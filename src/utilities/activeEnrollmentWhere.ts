import type { Where } from 'payload'

import { checkIsAdmin } from '@/access/utilities'
import { targetsNotInTrashWhere } from '@/collections/Enrollments/access/targetsNotInTrashWhere'

/**
 * Leaves out enrollments whose student, class or course is in the trash. Teachers get no extra
 * filter: their read access already has it, and Payload would limit a query on `student.*` to
 * the student accounts the teacher can read (none).
 */
export const activeEnrollmentWhere = (user: unknown): Where =>
  checkIsAdmin(user) ? targetsNotInTrashWhere() : {}
