import type { FieldAccess, PayloadRequest, Where } from 'payload'

import { checkCanTeach, checkIsAdmin } from './index'

// Access rules for courses, webinars, enrollments, attendance and recordings.
//
// Words used here:
//   staff of a course   = its teacher or a co-host
//   staff of a webinar  = its host, a co-host, or staff of its course
//   access to a webinar = may join it and watch its allowed recordings
//
// A student gets access to a (non-draft) webinar when its access mode is:
//   all        -> every logged-in user
//   selected   -> only the hand-picked students
//   enrollment -> students with an APPROVED enrollment for this webinar
//   course     -> everyone with access to the webinar's course
// A student gets access to a course when its mode is all, selected (and picked),
// or enrollment (and approved).
//
// Staff rights (host, co-host, course teacher) only count while the user is still an
// admin or an approved teacher. A teacher who is rejected or turned back into a student
// keeps only student access. The role is read fresh from the database, never from a
// possibly stale user object.

type Id = number

export type AccessScope = {
  userId: Id
  /** Admin or approved teacher right now (staff rights only count when true) */
  canTeach: boolean
  /** Courses this user teaches or co-hosts */
  staffCourseIds: Id[]
  /** Courses this user may attend (includes staff courses) */
  accessibleCourseIds: Id[]
  /** Webinars with an approved enrollment for this user */
  enrolledWebinarIds: Id[]
}

const ids = (docs: { id: number | string }[]): Id[] => docs.map((d) => Number(d.id))

/** `{ field in ids }`, or null when the list is empty (so it can be skipped) */
const inIds = (field: string, list: Id[]): Where | null =>
  list.length ? { [field]: { in: list } } : null

const or = (...parts: (Where | null)[]): Where | false => {
  const list = parts.filter(Boolean) as Where[]
  if (!list.length) return false
  return list.length === 1 ? list[0] : { or: list }
}

type MaybeUser = { id: number | string } | null | undefined

/** Loads the ids a user's access depends on. Cached on the request. */
export const getAccessScope = async (
  req: PayloadRequest,
  user: { id: number | string },
): Promise<AccessScope> => {
  const userId = Number(user.id)
  const cacheKey = `__accessScope_${userId}`
  const cached = req.context?.[cacheKey] as AccessScope | undefined
  if (cached) return cached

  const { payload } = req
  const current = await payload
    .findByID({
      collection: 'users',
      id: userId,
      depth: 0,
      overrideAccess: true,
      select: { role: true, teacherStatus: true },
      req,
    })
    .catch((): null => null)
  const canTeach = checkCanTeach(current)

  const enrollments = await payload.find({
    collection: 'enrollments',
    where: { and: [{ student: { equals: userId } }, { status: { equals: 'approved' } }] },
    depth: 0,
    limit: 0,
    pagination: false,
    overrideAccess: true,
    req,
  })
  const enrolledCourseIds: Id[] = []
  const enrolledWebinarIds: Id[] = []
  for (const e of enrollments.docs) {
    const course = relId(e.course)
    const webinar = relId(e.webinar)
    if (course) enrolledCourseIds.push(course)
    if (webinar) enrolledWebinarIds.push(webinar)
  }

  const staffCourseIds = canTeach
    ? ids(
        (
          await payload.find({
            collection: 'courses',
            where: { or: [{ teacher: { equals: userId } }, { coHosts: { in: [userId] } }] },
            depth: 0,
            limit: 0,
            pagination: false,
            overrideAccess: true,
            select: {},
            req,
          })
        ).docs,
      )
    : []

  const accessible = await payload.find({
    collection: 'courses',
    where: or(
      { accessMode: { equals: 'all' } },
      { and: [{ accessMode: { equals: 'selected' } }, { selectedStudents: { in: [userId] } }] },
      enrolledCourseIds.length
        ? { and: [{ accessMode: { equals: 'enrollment' } }, { id: { in: enrolledCourseIds } }] }
        : null,
    ) as Where,
    depth: 0,
    limit: 0,
    pagination: false,
    overrideAccess: true,
    select: {},
    req,
  })
  const accessibleCourseIds = [...new Set([...staffCourseIds, ...ids(accessible.docs)])]

  const scope: AccessScope = {
    userId,
    canTeach,
    staffCourseIds,
    accessibleCourseIds,
    enrolledWebinarIds,
  }
  if (req.context) req.context[cacheKey] = scope
  return scope
}

/** Clears the cached scope, e.g. after an enrollment changes inside the same request */
export const clearAccessScope = (req: PayloadRequest) => {
  if (!req.context) return
  for (const key of Object.keys(req.context)) {
    if (key.startsWith('__accessScope_')) delete req.context[key]
  }
}

export const relId = (value: unknown): Id | null => {
  if (value === null || value === undefined) return null
  if (typeof value === 'object') {
    const id = (value as { id?: unknown }).id
    return id === undefined || id === null ? null : Number(id)
  }
  return Number(value)
}

/* ---------------- Where builders ---------------- */

/** Courses the user teaches or co-hosts (null when the user cannot teach right now) */
export const courseStaffWhere = (scope: AccessScope): Where | null =>
  scope.canTeach
    ? { or: [{ teacher: { equals: scope.userId } }, { coHosts: { in: [scope.userId] } }] }
    : null

/** Courses a user may see (to attend, or to ask to enroll) */
export const courseVisibleWhere = (scope: AccessScope): Where =>
  or(
    courseStaffWhere(scope),
    { accessMode: { in: ['all', 'enrollment'] } },
    { and: [{ accessMode: { equals: 'selected' } }, { selectedStudents: { in: [scope.userId] } }] },
  ) as Where

/** Webinars the user hosts, co-hosts, or that belong to a course they run (null: none) */
export const webinarStaffWhere = (scope: AccessScope): Where | null =>
  scope.canTeach
    ? (or(
        { host: { equals: scope.userId } },
        { coHosts: { in: [scope.userId] } },
        inIds('course', scope.staffCourseIds),
      ) as Where)
    : null

const notDraft: Where = { status: { not_equals: 'draft' } }

/** Webinars the user may join (and whose allowed recordings they may watch) */
export const webinarAccessWhere = (scope: AccessScope): Where => {
  const studentRules = or(
    { accessMode: { equals: 'all' } },
    { and: [{ accessMode: { equals: 'selected' } }, { selectedStudents: { in: [scope.userId] } }] },
    scope.enrolledWebinarIds.length
      ? {
          and: [{ accessMode: { equals: 'enrollment' } }, { id: { in: scope.enrolledWebinarIds } }],
        }
      : null,
    scope.accessibleCourseIds.length
      ? {
          and: [
            { accessMode: { equals: 'course' } },
            { course: { in: scope.accessibleCourseIds } },
          ],
        }
      : null,
  ) as Where
  return or(webinarStaffWhere(scope), { and: [notDraft, studentRules] }) as Where
}

/** Webinars the user may see in lists: the ones they can join, plus ones open for enrollment */
export const webinarVisibleWhere = (scope: AccessScope): Where => ({
  or: [webinarAccessWhere(scope), { and: [notDraft, { accessMode: { equals: 'enrollment' } }] }],
})

/* ---------------- id lists (for rules on other collections) ---------------- */

const findWebinarIds = async (req: PayloadRequest, where: Where | null): Promise<Id[]> => {
  if (!where) return []
  const res = await req.payload.find({
    collection: 'webinars',
    where,
    depth: 0,
    limit: 0,
    pagination: false,
    overrideAccess: true,
    select: {},
    req,
  })
  return ids(res.docs)
}

export const getStaffWebinarIds = (req: PayloadRequest, scope: AccessScope) =>
  findWebinarIds(req, webinarStaffWhere(scope))

export const getAccessibleWebinarIds = (req: PayloadRequest, scope: AccessScope) =>
  findWebinarIds(req, webinarAccessWhere(scope))

/* ---------------- yes/no checks for API routes (Task 3+) ---------------- */

const matchesWebinar = async (
  req: PayloadRequest,
  webinarId: number | string,
  where: Where | null,
): Promise<boolean> => {
  if (!where) return false
  const { totalDocs } = await req.payload.count({
    collection: 'webinars',
    where: { and: [{ id: { equals: Number(webinarId) } }, where] },
    overrideAccess: true,
    req,
  })
  return totalDocs > 0
}

/**
 * Can this user join the webinar and watch its allowed recordings?
 * Admins: always. Host, co-hosts and course staff: always.
 * Others: by the webinar's access mode (never while it is a draft).
 */
export const canAccessWebinar = async (
  req: PayloadRequest,
  webinarId: number | string,
  user: MaybeUser = req.user,
): Promise<boolean> => {
  if (!user) return false
  if (checkIsAdmin(user)) return true
  const scope = await getAccessScope(req, user)
  return matchesWebinar(req, webinarId, webinarAccessWhere(scope))
}

/**
 * Can this user run the webinar (presenter rights, start/stop, recordings)?
 * Admins, the host, co-hosts and the course's teacher/co-hosts.
 */
export const canManageWebinar = async (
  req: PayloadRequest,
  webinarId: number | string,
  user: MaybeUser = req.user,
): Promise<boolean> => {
  if (!user) return false
  if (checkIsAdmin(user)) return true
  const scope = await getAccessScope(req, user)
  return matchesWebinar(req, webinarId, webinarStaffWhere(scope))
}

/** Is the user the course's teacher or a co-host (or an admin)? */
export const canManageCourse = async (
  req: PayloadRequest,
  courseId: number | string,
  user: MaybeUser = req.user,
): Promise<boolean> => {
  if (!user) return false
  if (checkIsAdmin(user)) return true
  const scope = await getAccessScope(req, user)
  return scope.staffCourseIds.includes(Number(courseId))
}

/* ---------------- field access: staff-only fields ---------------- */

/**
 * Read access for fields only staff should see (selected students, meeting id).
 * Works from the doc itself plus the cached scope, so it adds no query per doc.
 */
export const isStaffOfDoc =
  (kind: 'course' | 'webinar'): FieldAccess =>
  async ({ req, doc }) => {
    const user = req.user
    if (!user) return false
    if (checkIsAdmin(user)) return true
    if (!doc) return checkCanTeach(user)
    const scope = await getAccessScope(req, user)
    if (!scope.canTeach) return false
    const me = scope.userId
    const coHosts = Array.isArray(doc.coHosts) ? doc.coHosts.map(relId) : []
    if (coHosts.includes(me)) return true
    if (kind === 'course') {
      return relId(doc.teacher) === me || scope.staffCourseIds.includes(Number(doc.id))
    }
    const course = relId(doc.course)
    return relId(doc.host) === me || (course !== null && scope.staffCourseIds.includes(course))
  }
