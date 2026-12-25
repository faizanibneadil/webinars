import type { CollectionConfig } from 'payload'

import { isAdminField } from '@/access/isAdminField'
import { isAdminOrApprovedTeacher } from '@/access/isAdminOrApprovedTeacher'
import { isAdminOrOwner } from '@/access/isAdminOrOwner'
import { trashOrAdminDelete } from '@/access/trashOrAdminDelete'
import { trashForAdminsOnly } from '@/hooks/trashForAdminsOnly'

import { canReadMedia } from './access/canReadMedia'
import { canUpdateMedia } from './access/canUpdateMedia'
import { enforceMedia } from './hooks/enforceMedia'
import { mediaCacheHeaders } from './utilities/mediaCacheHeaders'

export const Media: CollectionConfig = {
  slug: 'media',
  trash: true,
  // A copy is a new upload, so it could turn a private class recording into a public file
  disableDuplicate: true,
  access: {
    read: canReadMedia,
    create: isAdminOrApprovedTeacher,
    update: canUpdateMedia,
    delete: trashOrAdminDelete(isAdminOrOwner('owner')),
  },
  admin: {
    defaultColumns: ['filename', 'alt', 'owner', 'webinar', 'showToStudents', 'createdAt'],
  },
  hooks: {
    beforeOperation: [trashForAdminsOnly],
    beforeChange: [enforceMedia],
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      required: true,
    },
    {
      name: 'owner',
      type: 'relationship',
      relationTo: 'users',
      index: true,
      access: {
        update: isAdminField,
      },
      admin: {
        position: 'sidebar',
        description: 'Who uploaded this file. Set automatically.',
      },
      hooks: {
        beforeChange: [
          ({ operation, value, req }) => {
            // On upload the owner is always the uploader, unless an admin picks someone
            if (operation === 'create' && req.user && !(req.user.role === 'admin' && value)) {
              return req.user.id
            }
            return value
          },
        ],
      },
    },
    {
      name: 'webinar',
      type: 'relationship',
      relationTo: 'webinars',
      index: true,
      admin: {
        position: 'sidebar',
        description: 'For class recordings: the webinar this file belongs to.',
      },
    },
    {
      name: 'showToStudents',
      label: 'Show to students',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: {
        position: 'sidebar',
        description: 'Allow students of the linked webinar to watch/download this recording.',
      },
    },
    {
      name: 'isPublic',
      label: 'Public image',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: {
        position: 'sidebar',
        description: 'Anyone can see it (e.g. course/webinar thumbnails). Never for recordings.',
      },
    },
    {
      name: 'recordingId',
      label: 'RealtimeKit recording ID',
      type: 'text',
      index: true,
      // Set by the recording webhook (server code) only
      access: { create: () => false, update: () => false },
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => Boolean(data?.recordingId),
      },
    },
    {
      name: 'recordingDuration',
      label: 'Recording length (seconds)',
      type: 'number',
      access: { create: () => false, update: () => false },
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => Boolean(data?.recordingId),
      },
    },
  ],
  upload: {
    // These are not supported on Workers yet due to lack of sharp
    crop: false,
    focalPoint: false,
    handlers: [mediaCacheHeaders],
  },
}
