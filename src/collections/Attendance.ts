import type { Access, CollectionConfig } from 'payload'

import { checkIsAdmin, isAdmin } from '../access'
import { getAccessScope, getStaffWebinarIds } from '../access/webinars'

// One row per join of a student to a live webinar. Written by server code
// (RealtimeKit webhooks, with overrideAccess) when the webinar tracks attendance.

const read: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  const scope = await getAccessScope(req, req.user)
  const webinarIds = await getStaffWebinarIds(req, scope)
  return {
    or: [
      { student: { equals: req.user.id } },
      ...(webinarIds.length ? [{ webinar: { in: webinarIds } }] : []),
    ],
  }
}

export const Attendance: CollectionConfig = {
  slug: 'attendance',
  admin: {
    defaultColumns: ['student', 'webinar', 'joinedAt', 'leftAt'],
  },
  access: {
    read,
    create: isAdmin,
    update: isAdmin,
    delete: isAdmin,
  },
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
  versions: false,
}
