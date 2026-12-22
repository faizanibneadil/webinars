import type { CollectionBeforeDeleteHook } from 'payload'

import { assertNotLastAdmin } from '../utilities/assertNotLastAdmin'

/** A person (logged-in admin) can't delete the last admin. Server code without a user can. */
export const keepLastAdmin: CollectionBeforeDeleteHook = async ({ id, req }) => {
  if (!req.user) return
  const target = await req.payload.findByID({
    collection: 'users',
    id,
    depth: 0,
    trash: true,
    overrideAccess: true,
    req,
  })
  if (target?.role === 'admin') await assertNotLastAdmin(req, id)
}
