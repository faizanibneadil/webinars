import type { Webinar } from '@/payload-types'
import type { MyEnrollments } from './getMyEnrollments'
import { isUpcoming } from './isUpcoming'
import { canJoinClass } from './canJoinClass'

/** findMyUpcoming's filter: joinable, live or coming up; live first, then by start time. */
export const pickUpcoming = (list: Webinar[], mine: MyEnrollments) =>
  list
    .filter((w) => isUpcoming(w) && canJoinClass(w, mine))
    .sort((a, b) => (a.status === 'live' ? 0 : 1) - (b.status === 'live' ? 0 : 1))
