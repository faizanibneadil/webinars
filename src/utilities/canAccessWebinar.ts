import type { PayloadRequest } from 'payload'

import { checkIsAdmin } from '@/access/utilities'

import { getAccessScope } from './getAccessScope'
import { matchesWebinar } from './matchesWebinar'
import { webinarAccessWhere } from './webinarAccessWhere'

/**
 * Can this user join the webinar and watch its allowed recordings?
 * Admins: always. Host, co-hosts and course staff: always.
 * Others: by the webinar's access mode (never while it is a draft).
 */
export const canAccessWebinar = async (
  req: PayloadRequest,
  webinarId: number | string,
  user: { id: number | string } | null | undefined = req.user,
): Promise<boolean> => {
  if (!user) return false
  if (checkIsAdmin(user)) return true
  const scope = await getAccessScope(req, user)
  return matchesWebinar(req, webinarId, webinarAccessWhere(scope))
}
