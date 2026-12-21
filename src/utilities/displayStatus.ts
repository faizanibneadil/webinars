import type { Webinar } from '@/payload-types'
import { isStartMissed } from './isStartMissed'

/** Status to show on a class: "missed" for a scheduled class whose start went by. */
export const displayStatus = (w: Pick<Webinar, 'status' | 'startTime'>): string =>
  isStartMissed(w) ? 'missed' : w.status
