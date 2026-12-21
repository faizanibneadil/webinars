import type { Payload } from 'payload'

import { PUBLIC_MODES } from './PUBLIC_MODES'
import { joinOf } from './joinOf'

export type PublicClass = {
  id: number
  title: string
  /** ISO start time */
  startTime: string
  /** minutes */
  duration: number
  courseTitle: string | null
  /** 'open': any student account; 'ask': enroll in the class or course and wait for approval */
  join: 'open' | 'ask'
}

const HOUR = 3600_000

/** Up to `limit` upcoming (or running) classes any student could see or ask to join. */
export async function findUpcomingPublicClasses(
  payload: Payload,
  limit = 3,
  now = Date.now(),
): Promise<PublicClass[]> {
  const res = await payload.find({
    collection: 'webinars',
    overrideAccess: true,
    where: {
      and: [
        { status: { in: ['scheduled', 'live'] } },
        // Classes last at most 10 hours: anything that started earlier is over
        { startTime: { greater_than: new Date(now - 10 * HOUR).toISOString() } },
        { accessMode: { in: [...PUBLIC_MODES, 'course'] } },
      ],
    },
    sort: 'startTime',
    limit: limit * 4,
    depth: 1,
    pagination: false,
    select: { title: true, startTime: true, duration: true, accessMode: true, course: true },
    populate: { courses: { title: true, accessMode: true } },
  })
  const out: PublicClass[] = []
  for (const doc of res.docs) {
    const start = new Date(doc.startTime).getTime()
    const duration = typeof doc.duration === 'number' ? doc.duration : 60
    if (!Number.isFinite(start) || start + duration * 60_000 <= now) continue
    const course =
      doc.course && typeof doc.course === 'object'
        ? (doc.course as { title?: unknown; accessMode?: unknown })
        : null
    const join = joinOf(doc.accessMode === 'course' ? course?.accessMode : doc.accessMode)
    if (!join) continue
    out.push({
      id: doc.id,
      title: String(doc.title ?? ''),
      startTime: new Date(start).toISOString(),
      duration,
      courseTitle: typeof course?.title === 'string' ? course.title : null,
      join,
    })
    if (out.length >= limit) break
  }
  return out
}
