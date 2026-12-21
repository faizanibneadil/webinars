import type { Webinar } from '@/payload-types'
import type { PublicWebinar } from './types'

export const publicWebinar = (w: Webinar): PublicWebinar => ({
  id: w.id,
  title: w.title,
  status: w.status,
  startTime: w.startTime,
  duration: w.duration,
  features: w.features,
})
