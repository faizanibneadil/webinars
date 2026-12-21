import type { Webinar } from '@/payload-types'
import { isLongPast } from './isLongPast'

/** Still worth showing under "coming up": live, or scheduled and not long past. */
export const isUpcoming = (w: Pick<Webinar, 'status' | 'startTime' | 'duration'>) =>
  w.status === 'live' || (w.status === 'scheduled' && !isLongPast(w))
