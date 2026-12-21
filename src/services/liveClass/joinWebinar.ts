import type { PayloadRequest } from 'payload'

import { type ActionResult, fail, ok } from '@/lib/actionResult'
import type { JoinData } from './types'
import { NOT_CONFIGURED, withRealtimeErrors } from './realtimeErrors'
import type { User } from '@/payload-types'
import { loadWebinar } from './loadWebinar'
import { webinarRole } from '@/utilities/webinarRole'
import { isRemoved } from '@/utilities/isRemoved'
import { publicWebinar } from './publicWebinar'
import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { ensureMeeting } from '@/lib/realtimekit/ensureMeeting'
import { presetFor } from '@/lib/realtimekit/presets'
import { getParticipantToken } from '@/lib/realtimekit/participantTokens'

/** A participant token for the live room (reused until near expiry). */
export const joinWebinar = (req: PayloadRequest, id: unknown): Promise<ActionResult<JoinData>> =>
  withRealtimeErrors(req, async () => {
    const user = req.user as User | null
    if (!user) return fail(401, 'Please log in.')
    const webinar = await loadWebinar(req, id)
    if (!webinar) return fail(404, 'Webinar not found.')

    const { presenter: isPresenter, allowed } = await webinarRole(req, webinar, user)
    if (!allowed) return fail(403, 'You do not have access to this class.')
    if (webinar.status === 'cancelled')
      return fail(409, 'This class was cancelled.', { code: 'cancelled' })
    if (!isPresenter && isRemoved(webinar, user.id)) {
      return fail(403, 'Your teacher removed you from this class.', { code: 'removed' })
    }
    if (!isPresenter && webinar.status !== 'live') {
      return fail(
        409,
        webinar.status === 'ended' ? 'This class has ended.' : 'This class has not started yet.',
        {
          code: webinar.status === 'ended' ? 'ended' : 'not_started',
          details: { webinar: publicWebinar(webinar) },
        },
      )
    }
    if (!isRealtimeConfigured()) {
      return fail(503, NOT_CONFIGURED, { code: 'realtime_not_configured' })
    }

    const meetingId = await ensureMeeting(req, webinar)
    // Tokens last the class time plus a buffer (see tokens.ts)
    const start = webinar.startTime ? new Date(webinar.startTime).getTime() : Date.now()
    const classEnd = start + (webinar.duration || 60) * 60_000
    // Chat / whiteboard toggles are enforced by the preset (RealtimeKit permissions)
    const preset = presetFor(isPresenter ? 'presenter' : 'viewer', webinar.features)
    // Reuses the stored token on a reload / rejoin: no RealtimeKit call (account rate limit)
    const { token, participantId, expiresOn } = await getParticipantToken(req, {
      webinarId: webinar.id,
      meetingId,
      userId: Number(user.id),
      userStamp: user.createdAt ?? null,
      name: user.name || user.username || `User ${user.id}`,
      preset,
      classEnd,
    })
    return ok({
      authToken: token,
      participantId,
      role: isPresenter ? ('presenter' as const) : ('viewer' as const),
      preset,
      expiresOn: expiresOn.toISOString(),
      // Only staff may see the meeting id (same rule as the field)
      ...(isPresenter ? { meetingId } : {}),
      webinar: publicWebinar(webinar),
    })
  })
