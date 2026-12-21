import type { PayloadRequest } from 'payload'

import { type ActionResult, fail, ok } from '@/lib/actionResult'
import type { LiveStatusData } from './types'
import type { User, Webinar } from '@/payload-types'
import { validId } from './loadWebinar'
import { accessSelect, webinarRole } from '@/utilities/webinarRole'
import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { isRemoved } from '@/utilities/isRemoved'

/**
 * Cheap status for the waiting room: same access rules as the live page, one indexed read,
 * no RealtimeKit call, no writes. Students who cannot see the class (no access, or a draft)
 * get 403.
 */
export const getLiveStatus = async (
  req: PayloadRequest,
  rawId: unknown,
): Promise<ActionResult<LiveStatusData>> => {
  const user = req.user as User | null
  if (!user) return fail(401, 'Please log in.')
  const id = validId(rawId)
  if (!id) return fail(404, 'Webinar not found.')
  const webinar = (await req.payload
    .findByID({
      collection: 'webinars',
      id,
      depth: 0,
      overrideAccess: true,
      select: { ...accessSelect, startTime: true, removedStudents: true },
      req,
    })
    .catch((): null => null)) as Webinar | null
  if (!webinar) return fail(404, 'Webinar not found.')
  const { presenter, allowed } = await webinarRole(req, webinar, user)
  if (!allowed) return fail(403, 'You do not have access to this class.')
  const status = webinar.status
  const canJoin =
    isRealtimeConfigured() &&
    status !== 'cancelled' &&
    (presenter || (status === 'live' && !isRemoved(webinar, Number(user.id))))
  return ok({ status, startTime: webinar.startTime ?? null, canJoin })
}
