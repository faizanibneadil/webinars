import type { PayloadRequest } from 'payload'

import type { Webinar } from '@/payload-types'
import { createMeeting } from '@/lib/realtimekit/api/meetings'
import { ensureAppSetup } from './appSetup'

/** Context flag so our own webinar updates don't re-run the meeting hook. */
export const SKIP_MEETING_HOOK = 'skipRealtimeMeetingHook'

/**
 * Returns the webinar's RealtimeKit meeting id, creating the meeting first when needed.
 * meetingId is only ever written here (server code, overrideAccess).
 */
export const ensureMeeting = async (
  req: PayloadRequest,
  webinar: Pick<Webinar, 'id' | 'title' | 'meetingId'>,
): Promise<string> => {
  if (webinar.meetingId) return webinar.meetingId
  // Re-read: another request may have just created it
  const fresh = await req.payload.findByID({
    collection: 'webinars',
    id: webinar.id,
    depth: 0,
    overrideAccess: true,
    select: { meetingId: true, title: true },
    req,
  })
  if (fresh?.meetingId) return fresh.meetingId

  await ensureAppSetup(req).catch((err) =>
    req.payload.logger.warn({ err: String(err), msg: 'RealtimeKit setup check failed' }),
  )
  const meeting = await createMeeting(fresh?.title || webinar.title || `Webinar ${webinar.id}`)
  await req.payload.update({
    collection: 'webinars',
    id: webinar.id,
    data: { meetingId: meeting.id },
    overrideAccess: true,
    depth: 0,
    context: { [SKIP_MEETING_HOOK]: true },
    req,
  })
  return meeting.id
}
