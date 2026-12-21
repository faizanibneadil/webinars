import type { CollectionConfig } from 'payload'

import { clearAccessScope } from '@/utilities/clearAccessScope'

import { canDeleteEnrollment } from './access/canDeleteEnrollment'
import { canReadEnrollment } from './access/canReadEnrollment'
import { canUpdateEnrollment } from './access/canUpdateEnrollment'
import { enforceEnrollment } from './hooks/enforceEnrollment'
import { resetAccessScope } from './hooks/resetAccessScope'

// A student's request to join a course or a single webinar whose access mode is "enrollment".
// Students create it (always pending); the course/webinar staff approve or reject it.

export const Enrollments: CollectionConfig = {
  slug: 'enrollments',
  admin: {
    defaultColumns: ['student', 'course', 'webinar', 'status', 'createdAt'],
  },
  access: {
    read: canReadEnrollment,
    create: ({ req: { user } }) => Boolean(user),
    update: canUpdateEnrollment,
    delete: canDeleteEnrollment,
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
    afterChange: [resetAccessScope],
    afterDelete: [({ req }) => clearAccessScope(req)],
  },
  versions: false,
}
