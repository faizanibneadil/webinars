import type { Webinar } from '@/payload-types'

/** Scheduled, and its start time went by more than 15 minutes ago without the teacher starting it. */
export const isStartMissed = (
  w: Pick<Webinar, 'status' | 'startTime'>,
  now = Date.now(),
): boolean => w.status === 'scheduled' && new Date(w.startTime).getTime() < now - 15 * 60_000
