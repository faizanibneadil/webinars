import type { PayloadRequest } from 'payload'

type TrashCollection = 'users' | 'media' | 'courses' | 'webinars' | 'enrollments'

/**
 * Moves a doc to the trash as the logged-in person (the collection's delete access decides).
 * Only an admin can restore it or delete it permanently, in the admin panel.
 */
export const moveToTrash = (
  req: PayloadRequest,
  collection: TrashCollection,
  id: number,
  { overrideAccess = false } = {},
) =>
  req.payload.update({
    collection,
    id,
    data: { deletedAt: new Date().toISOString() },
    depth: 0,
    overrideAccess,
    user: req.user,
    req,
  })
