import type { Webinar } from '@/payload-types'

/** A class that should have ended more than 6 hours ago (the teacher never started it). */
export const isLongPast = (w: Pick<Webinar, 'startTime' | 'duration'>, now = Date.now()) =>
  new Date(w.startTime).getTime() + (w.duration || 60) * 60_000 < now - 6 * 3600_000
