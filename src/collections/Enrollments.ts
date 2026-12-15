import type {
  Access,
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  CollectionConfig,
  Where,
} from 'payload'

import { checkIsAdmin } from '../access'
import {
  canManageCourse,
  canManageWebinar,
  clearAccessScope,
  courseVisibleWhere,
  getAccessScope,
  relId,
  webinarStaffWhereAt,
  webinarVisibleWhere,
} from '../access/webinars'
import { fail } from './shared'

// A student's request to join a course or a single webinar whose access mode is "enrollment".
// Students create it (always pending); the course/webinar staff approve or reject it.

const staffWhere = async (req: Parameters<Access>[0]['req']): Promise<Where[]> => {
  const scope = await getAccessScope(req, req.user!)
  const parts: Where[] = []
  if (scope.staffCourseIds.length) parts.push({ course: { in: scope.staffCourseIds } })
  // Through the webinar relationship (a join), so no list of webinar ids is loaded
  const webinars = webinarStaffWhereAt(scope, 'webinar')
  if (webinars) parts.push(webinars)
  return parts
}

const read: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  return {
    or: [{ student: { equals: req.user.id } }, ...(await staffWhere(req))],
  }
}

// A student may only take back a request that is still waiting. Approved and rejected
// answers are the teacher's: deleting a rejected one would let the student ask again.
const remove: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  return {
    or: [
      {
        and: [{ student: { equals: req.user.id } }, { status: { equals: 'pending' } }],
      },
      ...(await staffWhere(req)),
    ],
  }
}

const update: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  const parts = await staffWhere(req)
  return parts.length ? { or: parts } : false
}

const enforceEnrollment: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  const isAdmin = checkIsAdmin(req.user)

  if (operation === 'update') {
    // Who and what an enrollment is for never changes (except by an admin)
    if (!isAdmin && originalDoc) {
      data.student = relId(originalDoc.student)
      data.course = relId(originalDoc.course)
      data.webinar = relId(originalDoc.webinar)
    }
    return data
  }

  const course = relId(data.course)
  const webinar = relId(data.webinar)
  if (Boolean(course) === Boolean(webinar)) {
    fail(req, 'enrollments', 'course', 'Choose either a course or a webinar.')
  }

  if (!isAdmin && req.user) {
    const isStaff = course
      ? await canManageCourse(req, course)
      : await canManageWebinar(req, webinar!)
    if (!isStaff) {
      // A student asking for themselves: only pending, only for enrollment-mode targets they can see
      data.student = req.user.id
      data.status = 'pending'
      const scope = await getAccessScope(req, req.user)
      const open = course
        ? await req.payload.count({
            collection: 'courses',
            where: {
              and: [
                { id: { equals: course } },
                { accessMode: { equals: 'enrollment' } },
                courseVisibleWhere(scope),
              ],
            },
            overrideAccess: true,
            req,
          })
        : await req.payload.count({
            collection: 'webinars',
            where: {
              and: [
                { id: { equals: webinar } },
                { accessMode: { equals: 'enrollment' } },
                // No requests for classes that are over or cancelled
                { status: { in: ['scheduled', 'live'] } },
                webinarVisibleWhere(scope),
              ],
            },
            overrideAccess: true,
            req,
          })
      if (!open.totalDocs) {
        fail(req, 'enrollments', course ? 'course' : 'webinar', 'This is not open for enrollment.')
      }
    }
  }

  const student = relId(data.student)
  if (!student) fail(req, 'enrollments', 'student', 'A student is required.')

  const existing = await req.payload.count({
    collection: 'enrollments',
    where: {
      and: [
        { student: { equals: student } },
        course ? { course: { equals: course } } : { webinar: { equals: webinar } },
      ],
    },
    overrideAccess: true,
    req,
  })
  if (existing.totalDocs) {
    fail(req, 'enrollments', 'student', 'This student already has an enrollment here.')
  }
  return data
}

/** Access depends on enrollments, so drop any cached access info for this request */
const resetScope: CollectionAfterChangeHook = ({ doc, req }) => {
  clearAccessScope(req)
  return doc
}

export const Enrollments: CollectionConfig = {
  slug: 'enrollments',
  admin: {
    defaultColumns: ['student', 'course', 'webinar', 'status', 'createdAt'],
  },
  access: {
    read,
    create: ({ req: { user } }) => Boolean(user),
    update,
    delete: remove,
  },
  // One enrollment per student per course/class, enforced by the database so parallel
  // requests can't slip past the check in enforceEnrollment. (SQLite treats NULLs as
  // distinct, so course rows don't clash on the empty webinar column and vice versa.)
  indexes: [
    { fields: ['student', 'webinar'], unique: true },
    { fields: ['student', 'course'], unique: true },
  ],
  fields: [
    {
      name: 'student',
      type: 'relationship',
      relationTo: 'users',
      index: true,
      admin: { description: 'Set to the requesting student automatically.' },
    },
    {
      name: 'course',
      type: 'relationship',
      relationTo: 'courses',
      index: true,
    },
    {
      name: 'webinar',
      type: 'relationship',
      relationTo: 'webinars',
      index: true,
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      index: true,
      options: [
        { label: 'Pending', value: 'pending' },
        { label: 'Approved', value: 'approved' },
        { label: 'Rejected', value: 'rejected' },
      ],
      admin: { position: 'sidebar' },
    },
  ],
  hooks: {
    beforeChange: [enforceEnrollment],
    afterChange: [resetScope],
    afterDelete: [({ req }) => clearAccessScope(req)],
  },
  versions: false,
}
