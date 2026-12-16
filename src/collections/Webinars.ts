import type {
  Access,
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  CollectionBeforeValidateHook,
  CollectionConfig,
} from 'payload'

import { checkCanTeach, checkIsAdmin, isAdminOrApprovedTeacher } from '../access'
import {
  canManageCourse,
  getAccessScope,
  isStaffOfDoc,
  relId,
  webinarStaffWhere,
  webinarVisibleWhere,
} from '../access/webinars'
import {
  accessModeField,
  assertStudents,
  assertTeachers,
  fail,
  removeReplacedThumbnail,
  selectedStudentsField,
  toIds,
} from './shared'
import { isRealtimeConfigured, setMeetingStatus } from '../realtime/client'
import { webinarEndpoints } from '../realtime/endpoints'
import { revalidateLanding } from '../lib/revalidateLanding'
import { SKIP_MEETING_HOOK, ensureMeeting } from '../realtime/meeting'

// A webinar is one live class. It can stand alone or be one class of a course.
// Use `canAccessWebinar` / `canManageWebinar` from src/access/webinars.ts in API routes.

const read: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  return webinarVisibleWhere(await getAccessScope(req, req.user))
}

/** Host, co-hosts and course staff can edit. */
const update: Access = async ({ req }) => {
  if (!req.user) return false
  if (checkIsAdmin(req.user)) return true
  if (!checkCanTeach(req.user)) return false
  return webinarStaffWhere(await getAccessScope(req, req.user)) ?? false
}

/** Only the host (or an admin) can delete. */
const remove: Access = ({ req: { user } }) => {
  if (!user) return false
  if (checkIsAdmin(user)) return true
  if (!checkCanTeach(user)) return false
  return { host: { equals: user.id } }
}

/** Default access mode: "same as the course" for course classes, otherwise "all". */
const defaults: CollectionBeforeValidateHook = ({ data, operation, originalDoc }) => {
  if (!data) return data
  const course = data.course !== undefined ? data.course : originalDoc?.course
  if (operation === 'create' && !data.accessMode) data.accessMode = course ? 'course' : 'all'
  return data
}

const enforceWebinar: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  const isAdmin = checkIsAdmin(req.user)

  // Host = creator; only admins can choose or change the host
  if (operation === 'create') {
    if (!(isAdmin && data.host) && req.user) data.host = req.user.id
  } else if (!isAdmin && originalDoc) {
    data.host = relId(originalDoc.host)
  }
  const host = relId(data.host ?? originalDoc?.host)
  // Checked when the host is set or changed. A class whose host later lost teacher access
  // must still be editable (cancel it, move it, or hand it to another teacher).
  if (host && (operation === 'create' || host !== relId(originalDoc?.host)))
    await assertTeachers(req, 'webinars', 'host', [host])

  if (data.coHosts !== undefined) {
    const coHosts = toIds(data.coHosts).filter((id) => id !== host)
    data.coHosts = coHosts
    await assertTeachers(req, 'webinars', 'coHosts', coHosts)
  }

  if (data.selectedStudents !== undefined) {
    data.selectedStudents = [...new Set(toIds(data.selectedStudents))]
    await assertStudents(req, 'webinars', data.selectedStudents)
  }

  // Whole minutes only
  if (data.duration !== undefined && data.duration !== null && !Number.isInteger(data.duration)) {
    fail(req, 'webinars', 'duration', 'Use whole minutes (for example 45).')
  }

  // A new or moved start time can't be in the past (5 minutes of slack for slow forms).
  // Ended/cancelled classes, admins and server code (no user) are not checked.
  const status = data.status ?? originalDoc?.status
  const startChanged =
    data.startTime !== undefined &&
    (operation === 'create' ||
      new Date(data.startTime).getTime() !== new Date(originalDoc?.startTime).getTime())
  if (startChanged && req.user && !isAdmin && status !== 'ended' && status !== 'cancelled') {
    const start = new Date(data.startTime).getTime()
    if (Number.isFinite(start) && start < Date.now() - 5 * 60_000) {
      fail(req, 'webinars', 'startTime', 'Pick a start time in the future.')
    }
  }

  // A teacher can only put a class into a course they run
  const course = relId(data.course !== undefined ? data.course : originalDoc?.course)
  const courseChanged = data.course !== undefined && course !== relId(originalDoc?.course)
  if (course && courseChanged && !isAdmin && req.user) {
    if (!(await canManageCourse(req, course))) {
      fail(req, 'webinars', 'course', 'You can only add classes to a course you teach.')
    }
  }

  const accessMode = data.accessMode ?? originalDoc?.accessMode
  if (accessMode === 'course' && !course) {
    fail(req, 'webinars', 'accessMode', '"Same as the course" needs a course.')
  }
  return data
}

/**
 * Before a webinar is deleted: its enrollments and attendance go with it, and its
 * recordings are kept but unlinked (still private: only the owner and admins see them).
 */
const cleanUpBeforeDelete: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const { payload } = req
  // Unfinished recording copies are dropped too (R2 removes unfinished uploads after 7 days)
  for (const collection of ['enrollments', 'attendance', 'recording-imports'] as const) {
    await payload.delete({
      collection,
      where: { webinar: { equals: id } },
      overrideAccess: true,
      req,
    })
  }
  // No user on purpose: this is a system change, not the deleting user's media edit
  await payload.update({
    collection: 'media',
    where: { webinar: { equals: id } },
    data: { webinar: null, isPublic: false, showToStudents: false },
    overrideAccess: true,
    depth: 0,
  })
}

/**
 * Once a webinar is scheduled (or live), create its RealtimeKit meeting.
 * Never blocks saving: if RealtimeKit is not set up or fails, the meeting is created later
 * on the first join/start instead.
 */
const createMeetingWhenScheduled: CollectionAfterChangeHook = async ({ doc, req, context }) => {
  if (context?.[SKIP_MEETING_HOOK] || doc.meetingId) return doc
  if (doc.status !== 'scheduled' && doc.status !== 'live') return doc
  if (!isRealtimeConfigured()) return doc
  try {
    const meetingId = await ensureMeeting(req, doc)
    return { ...doc, meetingId }
  } catch (err) {
    req.payload.logger.error({ err: String(err), webinar: doc.id, msg: 'Could not create meeting' })
    return doc
  }
}

/** Close the RealtimeKit meeting of a deleted webinar so nobody can keep using it. */
const closeMeetingAfterDelete: CollectionAfterDeleteHook = async ({ doc, req }) => {
  if (!doc?.meetingId || !isRealtimeConfigured()) return
  await setMeetingStatus(doc.meetingId, 'INACTIVE').catch((err) =>
    req.payload.logger.warn({
      err: String(err),
      msg: 'Could not close meeting of deleted webinar',
    }),
  )
}

export const Webinars: CollectionConfig = {
  slug: 'webinars',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'startTime', 'status', 'host', 'course'],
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
    { name: 'topic', type: 'text' },
    {
      type: 'row',
      fields: [
        {
          name: 'startTime',
          label: 'Start time',
          type: 'date',
          required: true,
          index: true,
          admin: { date: { pickerAppearance: 'dayAndTime' } },
        },
        {
          name: 'duration',
          label: 'Duration (minutes)',
          type: 'number',
          required: true,
          defaultValue: 60,
          min: 5,
          max: 600,
        },
      ],
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'draft',
      index: true,
      options: [
        { label: 'Draft', value: 'draft' },
        { label: 'Scheduled', value: 'scheduled' },
        { label: 'Live', value: 'live' },
        { label: 'Ended', value: 'ended' },
        { label: 'Cancelled', value: 'cancelled' },
      ],
      admin: { position: 'sidebar', description: 'Students cannot see drafts.' },
    },
    {
      name: 'host',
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
      admin: { position: 'sidebar', description: 'Other approved teachers who present.' },
    },
    {
      name: 'course',
      type: 'relationship',
      relationTo: 'courses',
      index: true,
      admin: { position: 'sidebar', description: 'Optional: make this a class of a course.' },
    },
    accessModeField(true),
    selectedStudentsField('webinar'),
    {
      // Students a teacher removed from the live room. The join API refuses them until a
      // teacher lets them back in (POST /api/webinars/:id/remove-student { allow: true }).
      name: 'removedStudents',
      label: 'Removed from the live room',
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
      access: { create: () => false, update: () => false, read: isStaffOfDoc('webinar') },
      admin: {
        position: 'sidebar',
        readOnly: true,
        description: 'Let a student back in from the class page.',
      },
    },
    {
      name: 'meetingId',
      label: 'RealtimeKit meeting ID',
      type: 'text',
      index: true,
      // Filled by server code (overrideAccess) when the meeting is created
      // Only staff can read it; students join through the server's token API, never by this id
      access: { create: () => false, update: () => false, read: isStaffOfDoc('webinar') },
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'features',
      type: 'group',
      fields: [
        { name: 'whiteboard', type: 'checkbox', defaultValue: true },
        { name: 'autoRecording', label: 'Auto recording', type: 'checkbox', defaultValue: false },
        { name: 'chat', type: 'checkbox', defaultValue: true },
        { name: 'attendance', label: 'Track attendance', type: 'checkbox', defaultValue: false },
      ],
    },
  ],
  hooks: {
    beforeValidate: [defaults],
    beforeChange: [enforceWebinar],
    beforeDelete: [cleanUpBeforeDelete],
    afterChange: [createMeetingWhenScheduled, removeReplacedThumbnail, revalidateLanding],
    afterDelete: [closeMeetingAfterDelete, revalidateLanding],
  },
  endpoints: webinarEndpoints,
  versions: false,
}
