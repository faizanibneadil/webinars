import type {
  Access,
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  CollectionConfig,
} from 'payload'
import { APIError } from 'payload'

import { checkCanTeach, checkIsAdmin, isAdminOrApprovedTeacher } from '../access'
import { courseStaffWhere, courseVisibleWhere, getAccessScope, relId } from '../access/webinars'
import {
  accessModeField,
  assertStudents,
  assertTeachers,
  fail,
  removeReplacedThumbnail,
  selectedStudentsField,
  toIds,
} from './shared'
import { revalidateLanding } from '../lib/revalidateLanding'

const read: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  return courseVisibleWhere(await getAccessScope(req, req.user))
}

const update: Access = async ({ req }) => {
  const { user } = req
  if (!user) return false
  if (checkIsAdmin(user)) return true
  if (!checkCanTeach(user)) return false
  return courseStaffWhere(await getAccessScope(req, user)) ?? false
}

const remove: Access = ({ req: { user } }) => {
  if (!user) return false
  if (checkIsAdmin(user)) return true
  if (!checkCanTeach(user)) return false
  return { teacher: { equals: user.id } }
}

/** Teacher = creator (admins may pick); only admins can hand a course to someone else. */
const enforceCourse: CollectionBeforeChangeHook = async ({ data, originalDoc, operation, req }) => {
  const isAdmin = checkIsAdmin(req.user)
  if (operation === 'create') {
    if (!(isAdmin && data.teacher) && req.user) data.teacher = req.user.id
  } else if (!isAdmin && originalDoc) {
    data.teacher = relId(originalDoc.teacher)
  }
  const teacher = relId(data.teacher ?? originalDoc?.teacher)
  if (teacher) await assertTeachers(req, 'courses', 'teacher', [teacher])
  if (data.coHosts !== undefined) {
    const coHosts = toIds(data.coHosts).filter((id) => id !== teacher)
    data.coHosts = coHosts
    await assertTeachers(req, 'courses', 'coHosts', coHosts)
  }
  if (data.selectedStudents !== undefined) {
    data.selectedStudents = [...new Set(toIds(data.selectedStudents))]
    await assertStudents(req, 'courses', data.selectedStudents)
  }
  return data
}

/**
 * A course with classes can't be deleted: the classes would lose their access rules.
 * Otherwise its enrollments are removed with it.
 */
const blockDeleteWithClasses: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const { totalDocs } = await req.payload.count({
    collection: 'webinars',
    where: { course: { equals: id } },
    overrideAccess: true,
    req,
  })
  if (totalDocs) {
    throw new APIError(
      `This course still has ${totalDocs} class(es). Delete them or move them out of the course first.`,
      400,
      undefined,
      true,
    )
  }
  // Its enrollments mean nothing any more (done before the delete, while they still point here)
  await req.payload.delete({
    collection: 'enrollments',
    where: { course: { equals: id } },
    overrideAccess: true,
    req,
  })
}

export const Courses: CollectionConfig = {
  slug: 'courses',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'teacher', 'accessMode', 'updatedAt'],
  },
  access: {
    read,
    create: isAdminOrApprovedTeacher,
    update,
    delete: remove,
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'description', type: 'textarea' },
    { name: 'thumbnail', type: 'upload', relationTo: 'media' },
    {
      name: 'teacher',
      type: 'relationship',
      relationTo: 'users',
      index: true,
      admin: { position: 'sidebar', description: 'Set to the creator automatically.' },
    },
    {
      name: 'coHosts',
      label: 'Co-hosts',
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
      admin: {
        position: 'sidebar',
        description: 'Other approved teachers who help run this course.',
      },
    },
    accessModeField(false, 'all'),
    selectedStudentsField('course'),
  ],
  hooks: {
    beforeChange: [enforceCourse],
    beforeDelete: [blockDeleteWithClasses],
    afterChange: [removeReplacedThumbnail, revalidateLanding],
    afterDelete: [revalidateLanding],
  },
  versions: false,
}
