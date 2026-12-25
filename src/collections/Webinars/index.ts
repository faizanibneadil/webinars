import type { CollectionConfig } from 'payload'

import { isAdminOrApprovedTeacher } from '@/access/isAdminOrApprovedTeacher'
import { trashOrAdminDelete } from '@/access/trashOrAdminDelete'
import { isStaffOfDoc } from '@/utilities/isStaffOfDoc'
import { accessModeField } from '@/fields/accessModeField'
import { selectedStudentsField } from '@/fields/selectedStudentsField'
import { removeReplacedImages } from '@/hooks/removeReplacedImages'
import { revalidateLanding } from '@/hooks/revalidateLanding'
import { trashForAdminsOnly } from '@/hooks/trashForAdminsOnly'

import { canDeleteWebinar } from './access/canDeleteWebinar'
import { canReadWebinar } from './access/canReadWebinar'
import { canUpdateWebinar } from './access/canUpdateWebinar'
import { blockTrashWhileLive } from './hooks/blockTrashWhileLive'
import { cleanUpBeforeDelete } from './hooks/cleanUpBeforeDelete'
import { closeMeetingAfterDelete } from './hooks/closeMeetingAfterDelete'
import { closeMeetingAfterTrash } from './hooks/closeMeetingAfterTrash'
import { createMeetingWhenScheduled } from './hooks/createMeetingWhenScheduled'
import { enforceWebinar } from './hooks/enforceWebinar'
import { leaveRemovedStudents } from './hooks/leaveRemovedStudents'
import { protectLiveStatus } from './hooks/protectLiveStatus'
import { setDefaultAccessMode } from './hooks/setDefaultAccessMode'
import { webinarEndpoints } from '@/endpoints/realtimekit/webinarEndpoints'

// A webinar is one live class. It can stand alone or be one class of a course.
// API routes check rights with canAccessWebinar / canManageWebinar from src/utilities.

export const Webinars: CollectionConfig = {
  slug: 'webinars',
  trash: true,
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'startTime', 'status', 'host', 'course'],
  },
  access: {
    read: canReadWebinar,
    create: isAdminOrApprovedTeacher,
    update: canUpdateWebinar,
    delete: trashOrAdminDelete(canDeleteWebinar),
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'description', type: 'textarea' },
    { name: 'thumbnail', type: 'upload', relationTo: 'media' },
    {
      // Picked by a teacher in the live room (actions/live setStageImage)
      name: 'stageImage',
      label: 'Stage image',
      type: 'upload',
      relationTo: 'media',
      admin: {
        description:
          "Shown on the live stage while the teacher's camera and screen are off. Empty: the thumbnail.",
      },
    },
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
    beforeOperation: [trashForAdminsOnly],
    beforeValidate: [setDefaultAccessMode],
    beforeChange: [blockTrashWhileLive, protectLiveStatus, enforceWebinar, leaveRemovedStudents],
    beforeDelete: [cleanUpBeforeDelete],
    afterChange: [
      createMeetingWhenScheduled,
      closeMeetingAfterTrash,
      removeReplacedImages,
      revalidateLanding,
    ],
    afterDelete: [closeMeetingAfterDelete, revalidateLanding],
  },
  endpoints: webinarEndpoints,
  versions: false,
}
