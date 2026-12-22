import type { CollectionConfig } from 'payload'

import { isAdminOrApprovedTeacher } from '@/access/isAdminOrApprovedTeacher'
import { trashOrAdminDelete } from '@/access/trashOrAdminDelete'
import { accessModeField } from '@/fields/accessModeField'
import { selectedStudentsField } from '@/fields/selectedStudentsField'
import { removeReplacedImages } from '@/hooks/removeReplacedImages'
import { revalidateLanding } from '@/hooks/revalidateLanding'
import { trashForAdminsOnly } from '@/hooks/trashForAdminsOnly'

import { canDeleteCourse } from './access/canDeleteCourse'
import { canReadCourse } from './access/canReadCourse'
import { canUpdateCourse } from './access/canUpdateCourse'
import { blockDeleteWithClasses } from './hooks/blockDeleteWithClasses'
import { blockTrashWithClasses } from './hooks/blockTrashWithClasses'
import { enforceCourse } from './hooks/enforceCourse'

export const Courses: CollectionConfig = {
  slug: 'courses',
  trash: true,
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'teacher', 'accessMode', 'updatedAt'],
  },
  access: {
    read: canReadCourse,
    create: isAdminOrApprovedTeacher,
    update: canUpdateCourse,
    delete: trashOrAdminDelete(canDeleteCourse),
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
    beforeOperation: [trashForAdminsOnly],
    beforeChange: [blockTrashWithClasses, enforceCourse],
    beforeDelete: [blockDeleteWithClasses],
    afterChange: [removeReplacedImages, revalidateLanding],
    afterDelete: [revalidateLanding],
  },
  versions: false,
}
