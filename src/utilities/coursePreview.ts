import type { Payload } from 'payload'

import type { Webinar } from '@/payload-types'

export type PreviewClass = Pick<Webinar, 'id' | 'title' | 'startTime' | 'duration' | 'status'>

/**
 * Titles and times of a course's "same as the course" classes, for a student who can see
 * the course but has no access yet (enrollment pending/not asked). Only call it after the
 * student's own read of the course succeeded.
 */
export const coursePreview = async (payload: Payload, courseId: number) => {
  const res = await payload.find({
    collection: 'webinars',
    where: {
      and: [
        { course: { equals: courseId } },
        { accessMode: { equals: 'course' } },
        { status: { in: ['scheduled', 'live', 'ended'] } },
      ],
    },
    sort: 'startTime',
    limit: 200,
    depth: 0,
    overrideAccess: true,
    select: { title: true, startTime: true, duration: true, status: true },
  })
  return res.docs as PreviewClass[]
}
