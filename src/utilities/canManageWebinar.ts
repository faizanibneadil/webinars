import type { PayloadRequest } from 'payload'

import { checkIsAdmin } from '@/access/utilities'

import { getAccessScope } from './getAccessScope'
import { matchesWebinar } from './matchesWebinar'
import { webinarStaffWhere } from './webinarStaffWhere'

/**
 * Can this user run the webinar (presenter rights, start/stop, recordings)?
 * Admins, the host, co-hosts and the course's teacher/co-hosts.
 */
export const canManageWebinar = async (
  req: PayloadRequest,
  webinarId: number | string,
  user: { id: number | string } | null | undefined = req.user,
): Promise<boolean> => {
  if (!user) return false
  if (checkIsAdmin(user)) return true
  const scope = await getAccessScope(req, user)
  return matchesWebinar(req, webinarId, webinarStaffWhere(scope))
}
