import type { CollectionAfterChangeHook, Field, PayloadRequest } from 'payload'
import { ValidationError } from 'payload'

import type { Media } from '../payload-types'

import { isStaffOfDoc, relId } from '../access/webinars'

export const accessModeField = (withCourse: boolean, defaultValue?: string): Field => ({
  name: 'accessMode',
  label: 'Who can join',
  type: 'select',
  required: true,
  defaultValue,
  // Every access rule filters on it
  index: true,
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

/**
 * Throws unless every id is an existing student account. Runs in beforeChange, so a bad id
 * stops the save before anything is written (D1 has no transactions: a failed relation insert
 * would otherwise leave a half-applied save with the old picks already deleted).
 */
export const assertStudents = async (
  req: PayloadRequest,
  collection: 'courses' | 'webinars',
  userIds: number[],
) => {
  if (!userIds.length) return
  const unique = [...new Set(userIds)]
  const { totalDocs } = await req.payload.count({
    collection: 'users',
    where: { and: [{ id: { in: unique } }, { role: { equals: 'student' } }] },
    overrideAccess: true,
    req,
  })
  if (totalDocs !== unique.length) {
    throw new ValidationError({
      collection,
      errors: [
        {
          path: 'selectedStudents',
          message:
            'Some picked people are not students (or no longer exist). Remove them and save again.',
        },
      ],
      req,
    })
  }
}

export const fail = (req: PayloadRequest, collection: string, path: string, message: string) => {
  throw new ValidationError({ collection, errors: [{ path, message }], req })
}

/**
 * When a course/class thumbnail is replaced, delete the old image if nothing else uses it.
 * Only plain public images are removed (never recordings). Best effort: errors are logged.
 */
export const removeReplacedThumbnail: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  operation,
  req,
}) => {
  if (operation !== 'update') return doc
  const oldId = relId(previousDoc?.thumbnail)
  if (!oldId || oldId === relId(doc.thumbnail)) return doc
  try {
    const old: Media | null = await req.payload
      .findByID({ collection: 'media', id: oldId, depth: 0, overrideAccess: true, req })
      .catch((): null => null)
    if (!old || !old.isPublic || relId(old.webinar) || old.recordingId) return doc
    for (const collection of ['courses', 'webinars'] as const) {
      const { totalDocs } = await req.payload.count({
        collection,
        where: { thumbnail: { equals: oldId } },
        overrideAccess: true,
        req,
      })
      if (totalDocs) return doc
    }
    await req.payload.delete({ collection: 'media', id: oldId, overrideAccess: true, req })
  } catch (err) {
    req.payload.logger.warn({
      err: String(err),
      media: oldId,
      msg: 'Could not remove old thumbnail',
    })
  }
  return doc
}
