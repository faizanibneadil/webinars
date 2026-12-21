import type { Field } from 'payload'

import { isStaffOfDoc } from '@/utilities/isStaffOfDoc'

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
