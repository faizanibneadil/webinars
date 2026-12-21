import type { Payload, Where } from 'payload'

import { getAccessScope } from '@/utilities/getAccessScope'
import { isOpenWebinar } from '@/utilities/isOpenWebinar'
import type { Attendance, Course, Enrollment, Media, User, Webinar } from '@/payload-types'

import { getRequest } from './request'
import { listPopulate } from './teacher'

// Data for the student area (/student). Everything is read with the student's own access
// rules (overrideAccess: false), so a page never shows more than the API would. The only
// exception is coursePreview(): titles and times of a course's classes, so a student can see
// what a course they may ask to join contains.
//
// What a student can READ is a little wider than what they can JOIN:
//   - classes/courses with access mode "enrollment" are visible to everyone (to ask to join),
//     but only joinable with an approved enrollment.
//   - every other visible class/course is joinable (the access rules only show it then).

export type EnrollStatus = 'pending' | 'approved' | 'rejected'
export type EnrollState = { id: number; status: EnrollStatus }
export type MyEnrollments = {
  webinars: Map<number, EnrollState>
  courses: Map<number, EnrollState>
  docs: Enrollment[]
}

const relId = (v: unknown): number | null => {
  if (v === null || v === undefined) return null
  if (typeof v === 'object' && 'id' in (v as object)) return Number((v as { id: unknown }).id)
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

/**
 * Read as this user, through the page's shared request (one access scope per page view).
 * The `payload` argument of the helpers is kept for callers; the request carries the same one.
 */
const asUser = async (user: User) => ({
  req: await getRequest(user),
  overrideAccess: false as const,
})

/** All of the student's own enrollment requests (any status), newest first. */
export const getMyEnrollments = async (payload: Payload, user: User): Promise<MyEnrollments> => {
  const res = await payload.find({
    collection: 'enrollments',
    where: { student: { equals: user.id } },
    sort: '-createdAt',
    limit: 500,
    depth: 1,
    pagination: false,
    // Pages only show the title (and a class's status) of what was asked for
    select: { student: true, webinar: true, course: true, status: true, createdAt: true },
    populate: { webinars: { title: true, status: true }, courses: { title: true } },
    ...(await asUser(user)),
  })
  const webinars = new Map<number, EnrollState>()
  const courses = new Map<number, EnrollState>()
  for (const e of res.docs) {
    const state = { id: e.id, status: e.status as EnrollStatus }
    const w = relId(e.webinar)
    const c = relId(e.course)
    if (w) webinars.set(w, state)
    if (c) courses.set(c, state)
  }
  return { webinars, courses, docs: res.docs as Enrollment[] }
}

/** May the student open the live room of this (visible) class? */
export const canJoinClass = (w: Pick<Webinar, 'id' | 'accessMode'>, mine: MyEnrollments) =>
  w.accessMode !== 'enrollment' || mine.webinars.get(w.id)?.status === 'approved'

/** Does the student have access to this (visible) course's classes? */
export const hasCourseAccess = (c: Pick<Course, 'id' | 'accessMode'>, mine: MyEnrollments) =>
  c.accessMode !== 'enrollment' || mine.courses.get(c.id)?.status === 'approved'

/** "Needs approval" state of an item, or null when it is open to the student. */
export const enrollState = (
  kind: 'course' | 'webinar',
  item: { id: number; accessMode?: string | null },
  mine: MyEnrollments,
): EnrollState | 'none' | null => {
  if (item.accessMode !== 'enrollment') return null
  return (kind === 'course' ? mine.courses : mine.webinars).get(item.id) ?? 'none'
}

/** A class that should have ended more than 6 hours ago (the teacher never started it). */
export const isLongPast = (w: Pick<Webinar, 'startTime' | 'duration'>, now = Date.now()) =>
  new Date(w.startTime).getTime() + (w.duration || 60) * 60_000 < now - 6 * 3600_000

/** Scheduled, and its start time went by more than 15 minutes ago without the teacher starting it. */
export const isStartMissed = (
  w: Pick<Webinar, 'status' | 'startTime'>,
  now = Date.now(),
): boolean => w.status === 'scheduled' && new Date(w.startTime).getTime() < now - 15 * 60_000

/** Status to show on a class: "missed" for a scheduled class whose start went by. */
export const displayStatus = (w: Pick<Webinar, 'status' | 'startTime'>): string =>
  isStartMissed(w) ? 'missed' : w.status

/** Still worth showing under "coming up": live, or scheduled and not long past. */
export const isUpcoming = (w: Pick<Webinar, 'status' | 'startTime' | 'duration'>) =>
  w.status === 'live' || (w.status === 'scheduled' && !isLongPast(w))

/** Rough database filter for isUpcoming (old never-started classes are skipped). */
export const upcomingWhere = (): Where => ({
  or: [
    { status: { equals: 'live' } },
    {
      and: [
        { status: { equals: 'scheduled' } },
        // Longest class is 10 h, plus the 6 h grace period of isLongPast
        {
          startTime: {
            greater_than: new Date(Date.now() - 17 * 3600_000).toISOString(),
          },
        },
      ],
    },
  ],
})

const searchWords = (q: string | null | undefined) =>
  (q ?? '').trim().slice(0, 100).toLowerCase().split(/\s+/).filter(Boolean)

/**
 * Text search over title, topic and description (null when the query is empty). The
 * database `like` treats `%` and `_` as wildcards and can't escape them, so those are sent
 * as word breaks here and matchesSearch() then checks the real text.
 */
export const searchWhere = (q: string | null | undefined, fields: string[]): Where | null => {
  const words = searchWords(q)
    .flatMap((w) => w.split(/[%_\\]+/))
    .filter(Boolean)
  if (!searchWords(q).length) return null
  // Only wildcard characters: nothing to narrow in the database, matchesSearch() does it
  if (!words.length) return { or: fields.map((f) => ({ [f]: { exists: true } })) }
  const text = words.join(' ')
  return { or: fields.map((f) => ({ [f]: { like: text } })) }
}

/** Same rule as the database `like` (every word in one field), but with literal text. */
export const matchesSearch = (doc: object, q: string | null | undefined, fields: string[]) => {
  const words = searchWords(q)
  if (!words.length) return true
  return fields.some((f) => {
    const value = (doc as Record<string, unknown>)[f]
    if (typeof value !== 'string') return false
    const text = value.toLowerCase()
    return words.every((w) => text.includes(w))
  })
}

const and = (...parts: (Where | null | undefined)[]): Where | undefined => {
  const list = parts.filter(Boolean) as Where[]
  if (!list.length) return undefined
  return list.length === 1 ? list[0] : { and: list }
}

/** Classes the student can see (drafts are never visible to students). */
export const findClasses = async (
  payload: Payload,
  user: User,
  opts: { where?: Where | null; sort?: string; limit?: number } = {},
): Promise<Webinar[]> => {
  const res = await payload.find({
    collection: 'webinars',
    where: and({ status: { not_equals: 'draft' } }, opts.where),
    sort: opts.sort ?? 'startTime',
    limit: opts.limit ?? 200,
    depth: 1,
    pagination: false,
    populate: listPopulate,
    ...(await asUser(user)),
  })
  return res.docs
}

/** Courses the student can see (open ones, picked ones, and ones open for enrollment). */
export const findCourses = async (
  payload: Payload,
  user: User,
  opts: { where?: Where | null; limit?: number } = {},
): Promise<Course[]> => {
  const res = await payload.find({
    collection: 'courses',
    where: and(opts.where),
    sort: 'title',
    limit: opts.limit ?? 200,
    depth: 1,
    pagination: false,
    populate: listPopulate,
    ...(await asUser(user)),
  })
  return res.docs
}

/** Classes the student can join: live or coming up (live first, then by start time). */
export const findMyUpcoming = async (payload: Payload, user: User, mine: MyEnrollments) =>
  pickUpcoming(await findUpcomingClasses(payload, user), mine)

/** The visible classes findMyUpcoming picks from (can load in parallel with the enrollments). */
export const findUpcomingClasses = (payload: Payload, user: User) =>
  findClasses(payload, user, { where: upcomingWhere() })

/** findMyUpcoming's filter: joinable, live or coming up; live first, then by start time. */
export const pickUpcoming = (list: Webinar[], mine: MyEnrollments) =>
  list
    .filter((w) => isUpcoming(w) && canJoinClass(w, mine))
    .sort((a, b) => (a.status === 'live' ? 0 : 1) - (b.status === 'live' ? 0 : 1))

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

/**
 * Recordings the student may watch: the teacher switched on "Show to students", and for a
 * class open to everyone the student joined it (see recordingStudentWhere; the media read
 * access applies the rule, so lists, counts and the file URL all agree).
 */
export const findRecordings = async (
  payload: Payload,
  user: User,
  opts: { webinarId?: number; limit?: number; id?: number } = {},
): Promise<Media[]> => {
  const res = await payload.find({
    collection: 'media',
    where: and(
      { webinar: { exists: true } },
      { showToStudents: { equals: true } },
      opts.webinarId ? { webinar: { equals: opts.webinarId } } : null,
      opts.id ? { id: { equals: opts.id } } : null,
    ),
    sort: '-createdAt',
    limit: opts.limit ?? 200,
    depth: 1,
    pagination: false,
    ...(await asUser(user)),
  })
  // Defensive: depth 1 must have given us the class; drop anything unlinked
  return res.docs.filter((m) => m.webinar && typeof m.webinar === 'object')
}

/**
 * True when the class is open to everyone and the student did not join it, so its
 * recordings are not for them. Uses the request's cached access scope: no extra query.
 */
export const missedOpenClass = async (
  user: User,
  w: Pick<Webinar, 'id' | 'accessMode' | 'course'>,
): Promise<boolean> => {
  const scope = await getAccessScope(await getRequest(user), user)
  return isOpenWebinar(scope, w) && !scope.attendedWebinarIds.includes(w.id)
}

export type AttendanceLine = {
  webinar: Webinar
  firstJoin: string
  minutes: number
  joins: number
  inClass: boolean
}

const minutesBetween = (a: string, b?: string | null) => {
  const end = b ? new Date(b).getTime() : Date.now()
  return Math.max(0, Math.round((end - new Date(a).getTime()) / 60_000))
}

/** The student's own attendance, one line per class (all joins added up), newest first. */
export const findMyAttendance = async (payload: Payload, user: User) => {
  const res = await payload.find({
    collection: 'attendance',
    where: { student: { equals: user.id } },
    sort: '-joinedAt',
    limit: 1000,
    depth: 1,
    pagination: false,
    ...(await asUser(user)),
  })
  const lines = new Map<number, AttendanceLine>()
  for (const a of res.docs as Attendance[]) {
    if (!a.webinar || typeof a.webinar !== 'object') continue
    const id = a.webinar.id
    const line = lines.get(id) ?? {
      webinar: a.webinar,
      firstJoin: a.joinedAt,
      minutes: 0,
      joins: 0,
      inClass: false,
    }
    line.minutes += minutesBetween(a.joinedAt, a.leftAt)
    line.joins += 1
    if (!a.leftAt) line.inClass = true
    if (a.joinedAt < line.firstJoin) line.firstJoin = a.joinedAt
    lines.set(id, line)
  }
  return [...lines.values()].sort((x, y) => (x.firstJoin < y.firstJoin ? 1 : -1))
}

/** "1 h 5 min" / "12 min" */
export const formatMinutes = (m: number) => {
  const h = Math.floor(m / 60)
  const rest = m % 60
  if (!h) return `${rest} min`
  return rest ? `${h} h ${rest} min` : `${h} h`
}

/** Has the class's start time passed? */
export const hasStarted = (w: Pick<Webinar, 'startTime'>) =>
  new Date(w.startTime).getTime() <= Date.now()

/** Live, or scheduled to start within `minutes` (or already due): pages refresh themselves. */
export const isSoon = (w: Pick<Webinar, 'status' | 'startTime'>, minutes = 30) =>
  w.status === 'live' ||
  (w.status === 'scheduled' && new Date(w.startTime).getTime() - Date.now() < minutes * 60_000)
