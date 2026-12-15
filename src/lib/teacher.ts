import config from '@payload-config'
import { redirect } from 'next/navigation'
import { getPayload, type Where } from 'payload'

import { checkCanTeach, checkIsAdmin } from '@/access'
import type { Course, Media, User, Webinar } from '@/payload-types'

import { homePathFor, requireUser } from './session'

// Server helpers for the teacher dashboard (/teacher). Data is read with the user's own
// access rules (overrideAccess: false), so a teacher only ever sees what the API would show.

export type TeacherGate =
  | { ok: true; user: User }
  | { ok: false; user: User; reason: 'pending' | 'rejected' | 'revoked' }

/** Approved teachers and admins pass. Pending/rejected teachers get a waiting screen. */
export const requireTeacher = async (path: string): Promise<TeacherGate> => {
  const user = await requireUser(path)
  if (checkCanTeach(user)) return { ok: true, user }
  if (user.teacherStatus === 'pending') return { ok: false, user, reason: 'pending' }
  // Role "teacher" is only set on approval, so a non-approved teacher had access taken away
  if (user.role === 'teacher' || user.teacherStatus === 'removed')
    return { ok: false, user, reason: 'revoked' }
  if (user.teacherStatus === 'rejected') return { ok: false, user, reason: 'rejected' }
  redirect(homePathFor(user))
}

export const getPayloadClient = () => getPayload({ config })

const relId = (v: unknown): number | null => {
  if (v === null || v === undefined) return null
  if (typeof v === 'object' && 'id' in (v as object)) return Number((v as { id: unknown }).id)
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
export { relId }

/** Courses this user teaches or co-hosts (admins: all). */
export const getMyCourses = async (user: User): Promise<Course[]> => {
  const payload = await getPayloadClient()
  const where: Where | undefined = checkIsAdmin(user)
    ? undefined
    : { or: [{ teacher: { equals: user.id } }, { coHosts: { in: [user.id] } }] }
  const res = await payload.find({
    collection: 'courses',
    where,
    sort: '-updatedAt',
    limit: 200,
    depth: 1,
    user,
    overrideAccess: false,
  })
  return res.docs
}

/** Classes this user runs: host, co-host, or staff of the class's course (admins: all). */
export const getMyWebinars = async (
  user: User,
  opts: { courseIds?: number[]; extra?: Where; sort?: string; limit?: number } = {},
): Promise<Webinar[]> => {
  const payload = await getPayloadClient()
  let staff: Where | null = null
  if (!checkIsAdmin(user)) {
    const courseIds = opts.courseIds ?? (await getMyCourses(user)).map((c) => c.id)
    staff = {
      or: [
        { host: { equals: user.id } },
        { coHosts: { in: [user.id] } },
        ...(courseIds.length ? [{ course: { in: courseIds } }] : []),
      ],
    }
  }
  const parts = [staff, opts.extra].filter(Boolean) as Where[]
  const res = await payload.find({
    collection: 'webinars',
    where: parts.length ? { and: parts } : undefined,
    sort: opts.sort ?? 'startTime',
    limit: opts.limit ?? 300,
    depth: 1,
    user,
    overrideAccess: false,
  })
  return res.docs
}

export type Person = { id: number; name: string | null; username: string }

/** Names for user ids (teachers can't read other users through the API). Server only. */
export const getPeople = async (
  ids: (number | null | undefined)[],
): Promise<Map<number, Person>> => {
  const unique = [...new Set(ids.filter((v): v is number => typeof v === 'number'))]
  const map = new Map<number, Person>()
  if (!unique.length) return map
  const payload = await getPayloadClient()
  for (let i = 0; i < unique.length; i += 100) {
    const res = await payload.find({
      collection: 'users',
      where: { id: { in: unique.slice(i, i + 100) } },
      limit: 100,
      depth: 0,
      overrideAccess: true,
      select: { name: true, username: true },
    })
    for (const u of res.docs) {
      map.set(Number(u.id), {
        id: Number(u.id),
        name: u.name ?? null,
        username: u.username as string,
      })
    }
  }
  return map
}

export const personLabel = (p?: Person | null) => (p ? p.name || p.username : 'Unknown user')

export const mediaUrl = (m: unknown): string | null => {
  if (!m || typeof m !== 'object') return null
  return (m as Media).url ?? null
}

/** A scheduled class that should have ended more than 6 hours ago (never started). */
export const isLongPast = (w: Pick<Webinar, 'startTime' | 'duration'>) =>
  new Date(w.startTime).getTime() + (w.duration || 60) * 60_000 < Date.now() - 6 * 3600_000

/**
 * Enrollment requests waiting for this teacher: pending ones they can read, minus their
 * own requests as a student (same filter as /teacher/requests).
 */
export const countWaitingRequests = async (user: User): Promise<number> => {
  const payload = await getPayloadClient()
  const { totalDocs } = await payload.count({
    collection: 'enrollments',
    where: { and: [{ status: { equals: 'pending' } }, { student: { not_equals: user.id } }] },
    user,
    overrideAccess: false,
  })
  return totalDocs
}
