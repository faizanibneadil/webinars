import type { Payload } from 'payload'
import { unstable_cache } from 'next/cache'

// Public data for the landing page. Runs without a session (overrideAccess), so every query
// selects only public fields and maps them to plain DTOs: never host emails, meeting ids,
// selected or removed students.
//
// Cached with tag `landing` for 5 minutes; Webinars/Courses hooks call revalidateTag('landing').
// A small per-isolate memo backs it up, so even without a persistent Next data cache a Worker
// isolate queries D1 at most once per 5 minutes for the landing page.

export const LANDING_TAG = 'landing'
export const LANDING_REVALIDATE = 300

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

export type PublicCourse = {
  id: number
  title: string
  classCount: number
  join: 'open' | 'ask'
}

export type LandingData = { classes: PublicClass[]; courses: PublicCourse[] }

const EMPTY: LandingData = { classes: [], courses: [] }
const EMPTY_PROMISE = Promise.resolve(EMPTY)
const PUBLIC_MODES = ['all', 'enrollment']
const HOUR = 3600_000

const joinOf = (mode: unknown): 'open' | 'ask' | null =>
  mode === 'all' ? 'open' : mode === 'enrollment' ? 'ask' : null

const idOf = (v: unknown): number | null => {
  if (typeof v === 'number') return v
  if (v && typeof v === 'object' && typeof (v as { id?: unknown }).id === 'number')
    return (v as { id: number }).id
  return null
}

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

export async function loadLandingData(payload: Payload): Promise<LandingData> {
  const [classes, courses] = await Promise.all([
    findUpcomingPublicClasses(payload),
    findPublicCourses(payload),
  ])
  return { classes, courses }
}

// Throws when the database is unavailable, so a failure is never stored in the data cache
const load = async (): Promise<LandingData> => {
  // Imported here so a missing database (for example at build time) lands in the caller's catch
  const [{ getPayload }, { default: config }] = await Promise.all([
    import('payload'),
    import('@payload-config'),
  ])
  return loadLandingData(await getPayload({ config }))
}

const cached = unstable_cache(load, ['landing-data-v1'], {
  tags: [LANDING_TAG],
  revalidate: LANDING_REVALIDATE,
})

const safe = (onError?: () => void): Promise<LandingData> =>
  cached().catch((err) => {
    console.warn(
      JSON.stringify({ level: 'warn', msg: 'Landing data unavailable', err: String(err) }),
    )
    onError?.()
    return EMPTY
  })

/** After a failed load, try again sooner than the normal 5 minutes */
const RETRY_MS = 30_000

let memo: { at: number; ttl: number; data: Promise<LandingData> } | null = null

/** Landing data from the cache: upcoming public classes and public courses. */
export function getLandingData(): Promise<LandingData> {
  if (process.env.NODE_ENV !== 'production') return safe()
  const now = Date.now()
  if (!memo || now - memo.at > memo.ttl) {
    const entry = { at: now, ttl: LANDING_REVALIDATE * 1000, data: EMPTY_PROMISE }
    entry.data = safe(() => {
      entry.ttl = RETRY_MS
    })
    memo = entry
  }
  return memo.data
}
