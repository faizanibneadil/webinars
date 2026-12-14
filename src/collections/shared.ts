import type { Field, PayloadRequest } from 'payload'
import { ValidationError } from 'payload'

import { isStaffOfDoc, relId } from '../access/webinars'

export const accessModeField = (withCourse: boolean, defaultValue?: string): Field => ({
  name: 'accessMode',
  label: 'Who can join',
  type: 'select',
  required: true,
  defaultValue,
  options: [
    { label: 'All logged-in students', value: 'all' },
    { label: 'Only selected students', value: 'selected' },
    { label: 'Students with approved enrollment', value: 'enrollment' },
    ...(withCourse ? [{ label: 'Same as the course', value: 'course' }] : []),
  ],
  admin: {
    position: 'sidebar',
    description: withCourse
      ? 'When the class belongs to a course, "Same as the course" lets everyone with course access join.'
      : undefined,
  },
})

/** Hand-picked students. Only staff (and admins) can read who was picked. */
export const selectedStudentsField = (kind: 'course' | 'webinar'): Field => ({
  name: 'selectedStudents',
  label: 'Selected students',
  type: 'relationship',
  relationTo: 'users',
  hasMany: true,
  admin: {
    condition: (data) => data?.accessMode === 'selected',
    description: 'Only used when "Who can join" is "Only selected students".',
  },
  access: { read: isStaffOfDoc(kind) },
})

export const toIds = (value: unknown): number[] =>
  Array.isArray(value) ? (value.map(relId).filter((v) => v !== null) as number[]) : []

/** Throws unless every id is an admin or an approved teacher */
export const assertTeachers = async (
  req: PayloadRequest,
  collection: 'courses' | 'webinars',
  path: string,
  userIds: number[],
) => {
  if (!userIds.length) return
  const unique = [...new Set(userIds)]
  const { totalDocs } = await req.payload.count({
    collection: 'users',
    where: {
      and: [
        { id: { in: unique } },
        {
          or: [
            { role: { equals: 'admin' } },
            { and: [{ role: { equals: 'teacher' } }, { teacherStatus: { equals: 'approved' } }] },
          ],
        },
      ],
    },
    overrideAccess: true,
    req,
  })
  if (totalDocs !== unique.length) {
    throw new ValidationError({
      collection,
      errors: [{ path, message: 'Only approved teachers (or admins) can be chosen here.' }],
      req,
    })
  }
}

export const fail = (req: PayloadRequest, collection: string, path: string, message: string) => {
  throw new ValidationError({ collection, errors: [{ path, message }], req })
}
