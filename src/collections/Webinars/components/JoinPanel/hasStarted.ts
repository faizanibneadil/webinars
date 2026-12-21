import type { Webinar } from '@/payload-types'

/** Has the class's start time passed? */
export const hasStarted = (w: Pick<Webinar, 'startTime'>) =>
  new Date(w.startTime).getTime() <= Date.now()
