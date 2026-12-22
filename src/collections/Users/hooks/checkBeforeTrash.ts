import type { CollectionBeforeChangeHook } from 'payload'
import { APIError } from 'payload'

import { activeHostedWhere } from '@/utilities/activeHostedWhere'
import { isTrashAttempt } from '@/utilities/isTrashAttempt'

import { assertNotLastAdmin } from '../utilities/assertNotLastAdmin'

/** The last admin, and people whose classes students can still walk into, stay out of the trash. */
export const checkBeforeTrash: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  if (!isTrashAttempt(data) || !originalDoc || originalDoc.deletedAt) return data
  if (originalDoc.role === 'admin' && req.user) await assertNotLastAdmin(req, originalDoc.id)
  const { totalDocs } = await req.payload.count({
    collection: 'webinars',
    where: activeHostedWhere([originalDoc.id]),
    overrideAccess: true,
    req,
  })
  if (totalDocs) {
    throw new APIError(
      `This person still hosts ${totalDocs} live or scheduled class(es). Cancel them or give them to another teacher first.`,
      400,
      null,
      true,
    )
  }
  return data
}
