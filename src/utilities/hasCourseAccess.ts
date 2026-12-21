import type { Course } from '@/payload-types'
import type { MyEnrollments } from './getMyEnrollments'

/** Does the student have access to this (visible) course's classes? */
export const hasCourseAccess = (c: Pick<Course, 'id' | 'accessMode'>, mine: MyEnrollments) =>
  c.accessMode !== 'enrollment' || mine.courses.get(c.id)?.status === 'approved'
