import type { CollectionConfig } from 'payload'

import { NOTE_MAX_LENGTH } from '@/lib/noteRules'

import { canReadOwnNote } from './access/canReadOwnNote'

const nobody = () => false

// One private note per student per class, written in the live room. Only the saveNote server
// action (src/actions/notes.ts) writes them, with overrideAccess.

export const ClassNotes: CollectionConfig = {
  slug: 'class-notes',
  // Admins cannot read notes, so the admin panel has nothing to show
  admin: { hidden: true },
  access: {
    read: canReadOwnNote,
    create: nobody,
    update: nobody,
    delete: nobody,
  },
  indexes: [{ fields: ['student', 'webinar'], unique: true }],
  fields: [
    { name: 'student', type: 'relationship', relationTo: 'users', required: true },
    { name: 'webinar', type: 'relationship', relationTo: 'webinars', required: true, index: true },
    { name: 'text', type: 'textarea', maxLength: NOTE_MAX_LENGTH },
  ],
  versions: false,
}
