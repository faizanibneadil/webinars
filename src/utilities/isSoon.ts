import type { Webinar } from '@/payload-types'

/** Live, or scheduled to start within `minutes` (or already due): pages refresh themselves. */
export const isSoon = (w: Pick<Webinar, 'status' | 'startTime'>, minutes = 30) =>
  w.status === 'live' ||
  (w.status === 'scheduled' && new Date(w.startTime).getTime() - Date.now() < minutes * 60_000)
