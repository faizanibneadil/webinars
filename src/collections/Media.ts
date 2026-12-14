import type { CollectionConfig } from 'payload'

import { isAdminField, isAdminOrApprovedTeacher, isAdminOrOwner } from '../access'

// Media holds uploads, including class recordings. Files are NOT public:
// only admins and the uploader (owner) can read them for now.
// Student access to recordings (via `showToStudents`) is added with the webinars task.
export const Media: CollectionConfig = {
  slug: 'media',
  access: {
    read: isAdminOrOwner('owner'),
    create: isAdminOrApprovedTeacher,
    update: isAdminOrOwner('owner'),
    delete: isAdminOrOwner('owner'),
  },
  admin: {
    defaultColumns: ['filename', 'alt', 'owner', 'showToStudents', 'createdAt'],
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
      name: 'showToStudents',
      label: 'Show to students',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        position: 'sidebar',
        description: 'Allow students of the linked webinar to watch/download this recording.',
      },
    },
  ],
  upload: {
    // These are not supported on Workers yet due to lack of sharp
    crop: false,
    focalPoint: false,
  },
}
