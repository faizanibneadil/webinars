import type { PayloadRequest } from 'payload'

import { type ActionResult, fail, ok } from '@/lib/actionResult'
import { SKIP_MEETING_HOOK } from '@/lib/realtimekit/ensureMeeting'
import { relId } from '@/utilities/relId'

import { validId } from './loadWebinar'
import { requireStaff } from './requireStaff'
import { stageImageUrl } from './stageImageUrl'

/**
 * Staff: the image the stage shows while camera and screen are off. `mediaId` null goes back
 * to the class thumbnail. Only public images qualify: every student loads it.
 * Returns the URL the stage should show now.
 */
export const setStageImage = async (
  req: PayloadRequest,
  id: unknown,
  rawMediaId: unknown,
): Promise<ActionResult<{ url: string | null }>> => {
  const staff = await requireStaff(req, id)
  if (staff.ok === false) return staff.failure
  let mediaId: number | null = null
  if (rawMediaId !== null && rawMediaId !== undefined) {
    mediaId = validId(rawMediaId)
    if (!mediaId) return fail(400, 'Choose an image.')
    const media = await req.payload
      .findByID({ collection: 'media', id: mediaId, depth: 0, overrideAccess: true, req })
      .catch((): null => null)
    const image = Boolean(media?.mimeType?.startsWith('image/'))
    if (!media || !media.isPublic || !image || relId(media.webinar) || media.recordingId) {
      return fail(400, 'Choose an image you uploaded as a picture.')
    }
  }
  const updated = await req.payload.update({
    collection: 'webinars',
    id: staff.webinar.id,
    data: { stageImage: mediaId },
    depth: 0,
    overrideAccess: true,
    context: { [SKIP_MEETING_HOOK]: true },
    req,
  })
  return ok({ url: await stageImageUrl(req, updated) })
}
