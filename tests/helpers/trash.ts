import type { Payload } from 'payload'

import type { User } from '@/payload-types'

type Slug = 'webinars' | 'courses' | 'enrollments' | 'users'

/** What "Delete" does in the app: move the record to the trash as this person. */
export const trashAs = (payload: Payload, user: User, collection: Slug, id: number) =>
  payload.update({
    collection,
    id,
    data: { deletedAt: new Date().toISOString() },
    user,
    overrideAccess: false,
  })

/** An admin's "Delete permanently" on a record in the trash. */
export const destroyAs = (payload: Payload, user: User, collection: Slug, id: number) =>
  payload.delete({ collection, id, trash: true, user, overrideAccess: false })
