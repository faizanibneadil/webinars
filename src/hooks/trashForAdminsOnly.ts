import type { CollectionBeforeOperationHook } from 'payload'

import { checkIsAdmin } from '@/access/utilities'

/** Only admins can look into the trash or restore from it (`?trash=true` in the API). */
export const trashForAdminsOnly: CollectionBeforeOperationHook = ({
  args,
  overrideAccess,
  req,
}) => {
  if (overrideAccess || checkIsAdmin(req.user) || !('trash' in args) || !args.trash) return args
  return { ...args, trash: false }
}
