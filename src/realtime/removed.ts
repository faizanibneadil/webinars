import type { Webinar } from '../payload-types'

/** True when a teacher removed this user from the class's live room. */
export const isRemoved = (webinar: Pick<Webinar, 'removedStudents'>, userId: number) =>
  (webinar.removedStudents ?? []).some(
    (s) => (typeof s === 'object' && s !== null ? s.id : s) === userId,
  )
