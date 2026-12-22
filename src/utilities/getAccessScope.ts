import { sql } from '@payloadcms/db-d1-sqlite/drizzle'
import type { PayloadRequest } from 'payload'

import { checkCanTeach } from '@/access/utilities'

import { rememberForRequest } from './rememberForRequest'

// The ids a user's access to courses, webinars, enrollments, attendance and recordings
// depends on. The where builders in this folder turn it into Payload queries.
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
 * queries in a row). Plain reads of the tables Payload manages, so docs in the
 * trash are left out here by hand; it mirrors these rules:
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
        WHERE student_id = ${userId} AND status = 'approved' AND deleted_at IS NULL) AS enrollments,
      (SELECT json_group_array(id) FROM courses
        WHERE deleted_at IS NULL AND (teacher_id = ${userId}
           OR id IN (SELECT parent_id FROM courses_rels
                     WHERE path = 'coHosts' AND users_id = ${userId}))) AS staffCourses,
      (SELECT json_group_array(id) FROM courses
        WHERE deleted_at IS NULL AND (access_mode = 'all'
           OR (access_mode = 'selected' AND id IN (SELECT parent_id FROM courses_rels
                     WHERE path = 'selectedStudents' AND users_id = ${userId}))
           OR (access_mode = 'enrollment' AND id IN (SELECT course_id FROM enrollments
                     WHERE student_id = ${userId} AND status = 'approved'
                       AND course_id IS NOT NULL AND deleted_at IS NULL)))) AS accessibleCourses,
      (SELECT json_group_array(parent_id) FROM webinars_rels
        WHERE path = 'selectedStudents' AND users_id = ${userId}) AS selectedWebinars,
      (SELECT json_group_array(parent_id) FROM courses_rels
        WHERE path = 'selectedStudents' AND users_id = ${userId}) AS selectedCourses,
      (SELECT json_group_array(parent_id) FROM webinars_rels
        WHERE path = 'coHosts' AND users_id = ${userId}) AS coHostWebinars,
      (SELECT json_group_array(id) FROM courses WHERE access_mode = 'all' AND deleted_at IS NULL) AS openCourses,
      (SELECT json_group_array(DISTINCT webinar_id) FROM attendance
        WHERE student_id = ${userId} AND deleted_at IS NULL) AS attended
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
): Promise<AccessScope> =>
  rememberForRequest(req, `scope:${Number(user.id)}`, () => buildScope(req, user))
