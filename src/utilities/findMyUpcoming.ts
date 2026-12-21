import type { Payload } from 'payload'

import type { User } from '@/payload-types'
import type { MyEnrollments } from './getMyEnrollments'
import { findUpcomingClasses } from './findUpcomingClasses'
import { pickUpcoming } from './pickUpcoming'

/** Classes the student can join: live or coming up (live first, then by start time). */
export const findMyUpcoming = async (payload: Payload, user: User, mine: MyEnrollments) =>
  pickUpcoming(await findUpcomingClasses(payload, user), mine)
