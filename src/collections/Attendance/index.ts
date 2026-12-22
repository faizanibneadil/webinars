import type { CollectionConfig } from 'payload'

import { isAdmin } from '@/access/isAdmin'
import { trashOrAdminDelete } from '@/access/trashOrAdminDelete'
import { trashForAdminsOnly } from '@/hooks/trashForAdminsOnly'

import { canReadAttendance } from './access/canReadAttendance'

// One row per join of a student to a live webinar. Written by server code
// (RealtimeKit webhooks, with overrideAccess) for EVERY class: the rows also decide who may
// watch recordings of classes open to everyone. When a class does not track attendance
// (features.attendance off) its rows stay hidden from everyone but admins.

export const Attendance: CollectionConfig = {
  slug: 'attendance',
  trash: true,
  admin: {
    defaultColumns: ['student', 'webinar', 'joinedAt', 'leftAt'],
  },
  access: {
    read: canReadAttendance,
    create: isAdmin,
    update: isAdmin,
    delete: trashOrAdminDelete(isAdmin),
  },
  // Webhooks look up a student's open row in a class (leftAt not set yet)
  indexes: [{ fields: ['webinar', 'student', 'leftAt'] }],
  fields: [
    { name: 'student', type: 'relationship', relationTo: 'users', required: true, index: true },
    { name: 'webinar', type: 'relationship', relationTo: 'webinars', required: true, index: true },
    {
      name: 'joinedAt',
      label: 'Join time',
      type: 'date',
      required: true,
      admin: { date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'leftAt',
      label: 'Leave time',
      type: 'date',
      admin: { date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'peerId',
      type: 'text',
      index: true,
      // Unique: a repeated participantJoined webhook inserts nothing (ON CONFLICT DO NOTHING)
      unique: true,
      // RealtimeKit session peer id, used to match join/leave webhooks
      admin: { readOnly: true, position: 'sidebar' },
    },
  ],
  hooks: { beforeOperation: [trashForAdminsOnly] },
  versions: false,
}
