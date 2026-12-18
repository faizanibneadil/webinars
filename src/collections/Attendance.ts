import type { Access, CollectionConfig } from 'payload'

import { checkIsAdmin, isAdmin } from '../access'
import { getAccessScope, webinarStaffWhereAt } from '../access/webinars'

// One row per join of a student to a live webinar. Written by server code
// (RealtimeKit webhooks, with overrideAccess) for EVERY class: the rows also decide who may
// watch recordings of classes open to everyone. When a class does not track attendance
// (features.attendance off) its rows stay hidden from everyone but admins.

const read: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  // Staff rules go through the webinar relationship (a join): no webinar id list to load
  const staff = webinarStaffWhereAt(await getAccessScope(req, req.user), 'webinar')
  return {
    and: [
      { 'webinar.features.attendance': { equals: true } },
      { or: [{ student: { equals: req.user.id } }, ...(staff ? [staff] : [])] },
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
  versions: false,
}
