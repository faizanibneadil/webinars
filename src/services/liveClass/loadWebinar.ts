import type { PayloadRequest } from 'payload'

import { accessSelect } from '@/utilities/webinarRole'
import type { Webinar } from '@/payload-types'

/** Only what these operations use (no description, thumbnail, audit fields) */
const webinarSelect = {
  ...accessSelect,
  title: true,
  startTime: true,
  duration: true,
  features: true,
  removedStudents: true,
  meetingId: true,
} as const

export const validId = (id: unknown): number | null => {
  const n = Number(id)
  return Number.isInteger(n) && n > 0 ? n : null
}

export const loadWebinar = async (req: PayloadRequest, rawId: unknown): Promise<Webinar | null> => {
  const id = validId(rawId)
  if (!id) return null
  return (await req.payload
    .findByID({
      collection: 'webinars',
      id,
      depth: 0,
      overrideAccess: true,
      select: webinarSelect,
      req,
    })
    .catch((): null => null)) as Webinar | null
}
