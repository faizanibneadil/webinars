import type { CollectionBeforeDeleteHook } from 'payload'
import { APIError } from 'payload'

import { hasOtherAdmin } from '../utilities/hasOtherAdmin'

/** A person (logged-in admin) can't delete the last admin. Server code without a user can. */
export const keepLastAdmin: CollectionBeforeDeleteHook = async ({ id, req }) => {
  if (!req.user) return
  const target = await req.payload.findByID({
    collection: 'users',
    id,
    depth: 0,
    overrideAccess: true,
    req,
  })
  if (target?.role === 'admin' && !(await hasOtherAdmin(req, id))) {
    throw new APIError('At least one admin is required. Make another admin first.', 400, null, true)
  }
}
