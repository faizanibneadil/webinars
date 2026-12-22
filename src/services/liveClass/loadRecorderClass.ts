import type { PayloadRequest } from 'payload'

import { recorderKey } from '@/lib/realtimekit/recordings/recorderPage'
import type { RoomClass } from '@/components/LiveRoom/types'
import { relId } from '@/utilities/relId'

import { validId } from './loadWebinar'
import { stageImageUrl } from './stageImageUrl'

/** What the recorder page needs to draw a class's stage. */
export type RecorderClass = Pick<RoomClass, 'id' | 'whiteboard' | 'hostId' | 'stageImage'>

/** The class a recorder page address belongs to, or null when its key is wrong. */
export const loadRecorderClass = async (
  req: PayloadRequest,
  rawId: string,
  key: string,
): Promise<RecorderClass | null> => {
  const id = validId(rawId)
  if (!id || key !== (await recorderKey(id))) return null
  const webinar = await req.payload
    .findByID({
      collection: 'webinars',
      id,
      depth: 0,
      overrideAccess: true,
      select: { host: true, features: true, stageImage: true, thumbnail: true },
      req,
    })
    .catch((): null => null)
  if (!webinar) return null
  return {
    id,
    whiteboard: webinar.features?.whiteboard !== false,
    hostId: relId(webinar.host),
    stageImage: await stageImageUrl(req, webinar),
  }
}
