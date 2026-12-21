import type { Payload } from 'payload'

import type { User } from '@/payload-types'
import { findClasses } from './findClasses'
import { upcomingWhere } from './upcomingWhere'

/** The visible classes findMyUpcoming picks from (can load in parallel with the enrollments). */
export const findUpcomingClasses = (payload: Payload, user: User) =>
  findClasses(payload, user, { where: upcomingWhere() })
