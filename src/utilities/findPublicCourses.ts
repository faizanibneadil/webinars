import type { Payload } from 'payload'

import { PUBLIC_MODES } from './PUBLIC_MODES'
import { joinOf } from './joinOf'

export type PublicCourse = {
  id: number
  title: string
  classCount: number
  join: 'open' | 'ask'
}

const idOf = (v: unknown): number | null => {
  if (typeof v === 'number') return v
  if (v && typeof v === 'object' && typeof (v as { id?: unknown }).id === 'number')
    return (v as { id: number }).id
  return null
}

/** Up to `limit` courses open to every student or by approval, with at least one class. */
export async function findPublicCourses(payload: Payload, limit = 4): Promise<PublicCourse[]> {
  const courses = await payload.find({
    collection: 'courses',
    overrideAccess: true,
    where: { accessMode: { in: PUBLIC_MODES } },
    sort: '-updatedAt',
    limit: 20,
    depth: 0,
    pagination: false,
    select: { title: true, accessMode: true },
  })
  if (!courses.docs.length) return []
  const classes = await payload.find({
    collection: 'webinars',
    overrideAccess: true,
    where: {
      and: [
        { course: { in: courses.docs.map((c) => c.id) } },
        { status: { in: ['scheduled', 'live', 'ended'] } },
      ],
    },
    limit: 2000,
    depth: 0,
    pagination: false,
    select: { course: true },
  })
  const counts = new Map<number, number>()
  for (const w of classes.docs) {
    const id = idOf(w.course)
    if (id !== null) counts.set(id, (counts.get(id) ?? 0) + 1)
  }
  const out: PublicCourse[] = []
  for (const c of courses.docs) {
    const join = joinOf(c.accessMode)
    const classCount = counts.get(c.id) ?? 0
    // A course with no published class yet has nothing to show
    if (!join || !classCount) continue
    out.push({ id: c.id, title: String(c.title ?? ''), classCount, join })
    if (out.length >= limit) break
  }
  return out
}
