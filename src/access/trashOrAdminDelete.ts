import type { Access } from 'payload'

import { isTrashAttempt } from '@/utilities/isTrashAttempt'

import { checkIsAdmin } from './utilities'

/**
 * Delete access for a collection with trash. Payload asks this for both steps:
 * moving a doc to the trash (`canTrash` decides) and deleting it permanently, which only an
 * admin may do and only for docs that already are in the trash.
 */
export const trashOrAdminDelete =
  (canTrash: Access): Access =>
  (args) => {
    if (isTrashAttempt(args.data)) return canTrash(args)
    return checkIsAdmin(args.req.user) ? { deletedAt: { exists: true } } : false
  }
