import { sql } from '@payloadcms/db-d1-sqlite/drizzle'
import type { FieldAccess, PayloadRequest, Where } from 'payload'

import { checkCanTeach, checkIsAdmin } from './index'

// Access rules for courses, webinars, enrollments, attendance and recordings.
//
// Words used here:
//   staff of a course   = its teacher or a co-host
//   staff of a webinar  = its host, a co-host, or staff of its course
//   access to a webinar = may join it (recordings: see recordingStudentWhere)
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
  /** Webinars / courses that hand-picked this user (selected students) */
  selectedWebinarIds: Id[]
  selectedCourseIds: Id[]
  /** Webinars this user co-hosts (only counts while canTeach) */
  coHostWebinarIds: Id[]
  /** Courses open to every student (access mode "all") */
  openCourseIds: Id[]
  /** Webinars this user actually joined (a participant-joined webhook wrote an attendance row) */
  attendedWebinarIds: Id[]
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

/*
 * Per-request memo. It lives in `req.context` (one Map, shared by reference): Payload hands
 * access functions proxies of the request and copies `req.context` on nested calls, but
 * all of them keep pointing at the same Map. It stores the PROMISE (not the result), so
 * access functions that Payload runs at the same time share one computation instead of
 * each starting their own (a "cache stampede").
 */
const MEMO_KEY = '__accessMemo'

const memoOf = (req: PayloadRequest): Map<string, Promise<unknown>> => {
  if (!req.context) req.context = {}
  let map = req.context[MEMO_KEY] as Map<string, Promise<unknown>> | undefined
  if (!map) {
    map = new Map()
    req.context[MEMO_KEY] = map
  }
  return map
}

const remember = <T>(req: PayloadRequest, key: string, load: () => Promise<T>): Promise<T> => {
  const map = memoOf(req)
  const hit = map.get(key) as Promise<T> | undefined
  if (hit) return hit
  const promise = load()
  map.set(key, promise)
  // A failed load is not kept: the next caller tries again
  promise.catch(() => {
    if (map.get(key) === promise) map.delete(key)
  })
  return promise
}

/** Counts scope builds (tests check that one request builds a user's scope only once) */
export const scopeStats = { builds: 0 }

type ScopeRow = {
  role: string | null
  teacherStatus: string | null
  enrollments: string | null
  staffCourses: string | null
  accessibleCourses: string | null
  selectedWebinars: string | null
  selectedCourses: string | null
  coHostWebinars: string | null
  openCourses: string | null
  attended: string | null
}

const parseIds = (json: string | null): Id[] =>
  json ? (JSON.parse(json) as (number | null)[]).filter((v): v is number => v !== null) : []

/**
 * Everything the scope needs in ONE statement (one round trip to D1 instead of four
 * queries in a row). Plain reads of the tables Payload manages; it mirrors these rules:
 *   - role / teacher status: read fresh, never from the (maybe stale) user object
 *   - approved enrollments of the user (course or webinar)
 *   - courses the user teaches or co-hosts
 *   - courses the user may attend: mode "all", "selected" (and picked), or
 *     "enrollment" (with an approved enrollment)
 *   - webinars/courses that picked the user, and webinars the user co-hosts. With these
 *     lists (small: one user's picks) the where rules need no join on the `_rels` tables,
 *     so list queries run as one statement instead of two.
 *   - courses open to all, and the webinars the user really joined (attendance rows, written
 *     by the participant-joined webhook whether or not the class shows attendance). Recordings
 *     of classes open to everyone are only for students who attended (recordingWhere).
 */
const loadScopeRow = async (req: PayloadRequest, userId: Id): Promise<ScopeRow | undefined> => {
  const db = (req.payload.db as unknown as { drizzle: { all: <T>(q: unknown) => Promise<T[]> } })
    .drizzle
  const rows = await db.all<ScopeRow>(sql`
    SELECT
      (SELECT role FROM users WHERE id = ${userId}) AS role,
      (SELECT teacher_status FROM users WHERE id = ${userId}) AS teacherStatus,
      (SELECT json_group_array(json_array(course_id, webinar_id)) FROM enrollments
        WHERE student_id = ${userId} AND status = 'approved') AS enrollments,
      (SELECT json_group_array(id) FROM courses
        WHERE teacher_id = ${userId}
           OR id IN (SELECT parent_id FROM courses_rels
                     WHERE path = 'coHosts' AND users_id = ${userId})) AS staffCourses,
      (SELECT json_group_array(id) FROM courses
        WHERE access_mode = 'all'
           OR (access_mode = 'selected' AND id IN (SELECT parent_id FROM courses_rels
                     WHERE path = 'selectedStudents' AND users_id = ${userId}))
           OR (access_mode = 'enrollment' AND id IN (SELECT course_id FROM enrollments
                     WHERE student_id = ${userId} AND status = 'approved'
                       AND course_id IS NOT NULL))) AS accessibleCourses,
      (SELECT json_group_array(parent_id) FROM webinars_rels
        WHERE path = 'selectedStudents' AND users_id = ${userId}) AS selectedWebinars,
      (SELECT json_group_array(parent_id) FROM courses_rels
        WHERE path = 'selectedStudents' AND users_id = ${userId}) AS selectedCourses,
      (SELECT json_group_array(parent_id) FROM webinars_rels
        WHERE path = 'coHosts' AND users_id = ${userId}) AS coHostWebinars,
      (SELECT json_group_array(id) FROM courses WHERE access_mode = 'all') AS openCourses,
      (SELECT json_group_array(DISTINCT webinar_id) FROM attendance
        WHERE student_id = ${userId}) AS attended
  `)
  return rows[0]
}

const buildScope = async (req: PayloadRequest, user: { id: number | string }) => {
  scopeStats.builds += 1
  const userId = Number(user.id)
  const row = await loadScopeRow(req, userId)
  const canTeach = checkCanTeach({ id: userId, role: row?.role, teacherStatus: row?.teacherStatus })

  const enrolledWebinarIds: Id[] = []
  for (const [, webinar] of row?.enrollments
    ? (JSON.parse(row.enrollments) as [number | null, number | null][])
    : []) {
    if (webinar) enrolledWebinarIds.push(Number(webinar))
  }
  const staffCourseIds = canTeach ? parseIds(row?.staffCourses ?? null) : []
  const accessibleCourseIds = [
    ...new Set([...staffCourseIds, ...parseIds(row?.accessibleCourses ?? null)]),
  ]

  const scope: AccessScope = {
    userId,
    canTeach,
    staffCourseIds,
    accessibleCourseIds,
    enrolledWebinarIds,
    selectedWebinarIds: [...new Set(parseIds(row?.selectedWebinars ?? null))],
    selectedCourseIds: [...new Set(parseIds(row?.selectedCourses ?? null))],
    coHostWebinarIds: canTeach ? [...new Set(parseIds(row?.coHostWebinars ?? null))] : [],
    openCourseIds: parseIds(row?.openCourses ?? null),
    attendedWebinarIds: [...new Set(parseIds(row?.attended ?? null))],
  }
  return scope
}

/**
 * Loads the ids a user's access depends on. Built once per request and user: parallel
 * callers share the same in-flight promise.
 */
export const getAccessScope = (
  req: PayloadRequest,
  user: { id: number | string },
): Promise<AccessScope> => remember(req, `scope:${Number(user.id)}`, () => buildScope(req, user))

/** Clears the cached scope, e.g. after an enrollment changes inside the same request */
export const clearAccessScope = (req: PayloadRequest) => {
  ;(req.context?.[MEMO_KEY] as Map<string, unknown> | undefined)?.clear()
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
    ? (or({ teacher: { equals: scope.userId } }, inIds('id', scope.staffCourseIds)) as Where)
    : null

/** Courses a user may see (to attend, or to ask to enroll) */
export const courseVisibleWhere = (scope: AccessScope): Where =>
  or(
    courseStaffWhere(scope),
    { accessMode: { in: ['all', 'enrollment'] } },
    scope.selectedCourseIds.length
      ? { and: [{ accessMode: { equals: 'selected' } }, { id: { in: scope.selectedCourseIds } }] }
      : null,
  ) as Where

/** Webinars the user hosts, co-hosts, or that belong to a course they run (null: none) */
export const webinarStaffWhere = (scope: AccessScope): Where | null =>
  scope.canTeach
    ? (or(
        { host: { equals: scope.userId } },
        inIds('id', scope.coHostWebinarIds),
        inIds('course', scope.staffCourseIds),
      ) as Where)
    : null

const notDraft: Where = { status: { not_equals: 'draft' } }

/** Webinars the user may join (recordings have their own rule: recordingStudentWhere) */
export const webinarAccessWhere = (scope: AccessScope): Where => {
  const studentRules = or(
    { accessMode: { equals: 'all' } },
    scope.selectedWebinarIds.length
      ? { and: [{ accessMode: { equals: 'selected' } }, { id: { in: scope.selectedWebinarIds } }] }
      : null,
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

/*
 * Class recordings (media docs with a `webinar`). Staff of the webinar always see them. A
 * student additionally needs "Show to students" on the file (checked by the caller) and:
 *   - a class open to everyone (mode "all", or "course" whose course is open to all):
 *     the student must have JOINED that class (an attendance row)
 *   - a class for specific students ("selected", "enrollment" with an approved request,
 *     "course" whose course is selected/enrollment based): every student allowed in,
 *     even one who missed the class
 */

/** Is the webinar open to every student (so its recordings need attendance)? */
export const isOpenWebinar = (
  scope: Pick<AccessScope, 'openCourseIds'>,
  doc: Pick<WebinarAccessDoc, 'accessMode' | 'course'>,
): boolean => {
  if (doc.accessMode === 'all') return true
  if (doc.accessMode !== 'course') return false
  const course = relId(doc.course)
  return course !== null && scope.openCourseIds.includes(course)
}

/** Webinars whose recordings this user may watch as a student (drafts never) */
export const recordingStudentWhere = (scope: AccessScope): Where | false => {
  const attended = scope.attendedWebinarIds
  const open = new Set(scope.openCourseIds)
  const restrictedCourses = scope.accessibleCourseIds.filter((c) => !open.has(c))
  const openCourses = scope.accessibleCourseIds.filter((c) => open.has(c))
  const rules = or(
    attended.length ? { and: [{ accessMode: { equals: 'all' } }, { id: { in: attended } }] } : null,
    scope.selectedWebinarIds.length
      ? { and: [{ accessMode: { equals: 'selected' } }, { id: { in: scope.selectedWebinarIds } }] }
      : null,
    scope.enrolledWebinarIds.length
      ? {
          and: [{ accessMode: { equals: 'enrollment' } }, { id: { in: scope.enrolledWebinarIds } }],
        }
      : null,
    restrictedCourses.length
      ? { and: [{ accessMode: { equals: 'course' } }, { course: { in: restrictedCourses } }] }
      : null,
    openCourses.length && attended.length
      ? {
          and: [
            { accessMode: { equals: 'course' } },
            { course: { in: openCourses } },
            { id: { in: attended } },
          ],
        }
      : null,
  )
  return rules ? { and: [notDraft, rules] } : false
}

/** Same as recordingStudentWhere, through the `field` relationship of another collection */
export const recordingStudentWhereAt = (scope: AccessScope, field: string): Where | null => {
  const where = recordingStudentWhere(scope)
  return where ? throughRelation(where, field) : null
}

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

/** Ids of the webinars the user runs. Loaded once per request. */
export const getStaffWebinarIds = (req: PayloadRequest, scope: AccessScope) =>
  remember(req, `staffWebinars:${scope.userId}`, () =>
    findWebinarIds(req, webinarStaffWhere(scope)),
  )

/** Ids of the webinars the user may join. Loaded once per request. Prefer the `*At` where builders below. */
export const getAccessibleWebinarIds = (req: PayloadRequest, scope: AccessScope) =>
  remember(req, `accessWebinars:${scope.userId}`, () =>
    findWebinarIds(req, webinarAccessWhere(scope)),
  )

/**
 * Rewrites a webinar `where` so it applies through a relationship field of another
 * collection: `{ host: ... }` -> `{ 'webinar.host': ... }`, `{ id: ... }` -> `{ webinar: ... }`.
 * The database joins the webinar row, so no list of webinar ids has to be loaded first.
 */
export const throughRelation = (where: Where, field: string): Where => {
  const out: Where = {}
  for (const [key, value] of Object.entries(where)) {
    if ((key === 'and' || key === 'or') && Array.isArray(value)) {
      out[key] = (value as Where[]).map((w) => throughRelation(w, field))
    } else {
      out[key === 'id' ? field : `${field}.${key}`] = value as Where[string]
    }
  }
  return out
}

/** Docs whose `field` points at a webinar the user runs (null: none) */
export const webinarStaffWhereAt = (scope: AccessScope, field: string): Where | null => {
  const where = webinarStaffWhere(scope)
  return where ? throughRelation(where, field) : null
}

/** Docs whose `field` points at a webinar the user may join */
export const webinarAccessWhereAt = (scope: AccessScope, field: string): Where =>
  throughRelation(webinarAccessWhere(scope), field)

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

/** The webinar fields `webinarRights` needs (a depth-0 doc read with overrideAccess) */
export type WebinarAccessDoc = {
  id: number | string
  status?: string | null
  accessMode?: string | null
  host?: unknown
  coHosts?: unknown
  course?: unknown
  selectedStudents?: unknown
}

const idList = (value: unknown): Id[] =>
  Array.isArray(value) ? (value.map(relId).filter((v) => v !== null) as Id[]) : []

/**
 * Same answers as canManageWebinar / canAccessWebinar, worked out from a webinar doc that
 * is already loaded plus the cached scope: no extra query. The rules mirror
 * webinarStaffWhere / webinarAccessWhere (a test keeps them in step).
 */
export const webinarRights = async (
  req: PayloadRequest,
  doc: WebinarAccessDoc,
  user: MaybeUser = req.user,
): Promise<{ manage: boolean; access: boolean }> => {
  if (!user) return { manage: false, access: false }
  if (checkIsAdmin(user)) return { manage: true, access: true }
  const scope = await getAccessScope(req, user)
  const me = scope.userId
  const course = relId(doc.course)
  const manage =
    scope.canTeach &&
    (relId(doc.host) === me ||
      idList(doc.coHosts).includes(me) ||
      (course !== null && scope.staffCourseIds.includes(course)))
  if (manage) return { manage, access: true }
  if (doc.status === 'draft') return { manage, access: false }
  let access = false
  switch (doc.accessMode) {
    case 'all':
      access = true
      break
    case 'selected':
      access = idList(doc.selectedStudents).includes(me)
      break
    case 'enrollment':
      access = scope.enrolledWebinarIds.includes(Number(doc.id))
      break
    case 'course':
      access = course !== null && scope.accessibleCourseIds.includes(course)
      break
  }
  return { manage, access }
}

/* ---------------- field access: staff-only fields ---------------- */

/**
 * Read access for fields only staff should see (selected students, meeting id).
 * Works from the doc itself plus the cached scope, so it adds no query per doc.
 * Filtering on these fields (no doc) is admin only.
 */
export const isStaffOfDoc =
  (kind: 'course' | 'webinar'): FieldAccess =>
  async ({ req, doc }) => {
    const user = req.user
    if (!user) return false
    if (checkIsAdmin(user)) return true
    // No doc = a where/sort check on the field. Only admins may filter on it, otherwise a
    // teacher could probe other teachers' meeting ids or picked/removed students.
    if (!doc) return false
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
