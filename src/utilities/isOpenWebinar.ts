import type { Webinar } from '@/payload-types'
import type { AccessScope } from './getAccessScope'
import { relId } from './relId'

/** Is the webinar open to every student (so its recordings need attendance)? */
export const isOpenWebinar = (
  scope: Pick<AccessScope, 'openCourseIds'>,
  doc: Pick<Webinar, 'accessMode' | 'course'>,
): boolean => {
  if (doc.accessMode === 'all') return true
  if (doc.accessMode !== 'course') return false
  const course = relId(doc.course)
  return course !== null && scope.openCourseIds.includes(course)
}
