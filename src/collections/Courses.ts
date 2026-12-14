import type { Access, CollectionBeforeChangeHook, CollectionConfig } from 'payload'

import { checkCanTeach, checkIsAdmin, isAdminOrApprovedTeacher } from '../access'
import { courseStaffWhere, courseVisibleWhere, getAccessScope, relId } from '../access/webinars'
import { accessModeField, assertTeachers, selectedStudentsField, toIds } from './shared'

const read: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  return courseVisibleWhere(await getAccessScope(req, Number(req.user.id)))
}

const update: Access = ({ req: { user } }) => {
  if (!user) return false
  if (checkIsAdmin(user)) return true
  if (!checkCanTeach(user)) return false
  return courseStaffWhere(Number(user.id))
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
  return data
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
    selectedStudentsField,
  ],
  hooks: {
    beforeChange: [enforceCourse],
  },
  versions: false,
}
