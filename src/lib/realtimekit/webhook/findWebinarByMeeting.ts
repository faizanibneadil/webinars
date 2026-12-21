import type { PayloadRequest } from 'payload'

import type { Webinar } from '@/payload-types'

export const findWebinarByMeeting = async (req: PayloadRequest, meetingId?: string) => {
  if (!meetingId) return null
  const res = await req.payload.find({
    collection: 'webinars',
    where: { meetingId: { equals: meetingId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  return (res.docs[0] as Webinar | undefined) ?? null
}
