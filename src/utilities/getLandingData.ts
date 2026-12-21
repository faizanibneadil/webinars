import type { Payload } from 'payload'
import { unstable_cache } from 'next/cache'

import type { PublicClass } from './findUpcomingPublicClasses'
import type { PublicCourse } from './findPublicCourses'
import { findUpcomingPublicClasses } from './findUpcomingPublicClasses'
import { findPublicCourses } from './findPublicCourses'

// Public data for the landing page. Runs without a session (overrideAccess), so every query
// selects only public fields and maps them to plain DTOs: never host emails, meeting ids,
// selected or removed students.
//
// Cached with tag `landing` for 5 minutes; Webinars/Courses hooks call revalidateTag('landing').
// A small per-isolate memo backs it up, so even without a persistent Next data cache a Worker
// isolate queries D1 at most once per 5 minutes for the landing page.

export const LANDING_TAG = 'landing'

export const LANDING_REVALIDATE = 300

export type LandingData = { classes: PublicClass[]; courses: PublicCourse[] }

const EMPTY: LandingData = { classes: [], courses: [] }

const EMPTY_PROMISE = Promise.resolve(EMPTY)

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
