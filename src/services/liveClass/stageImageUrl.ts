import type { PayloadRequest } from 'payload'

import type { Webinar } from '@/payload-types'
import { relId } from '@/utilities/relId'

/**
 * The image the live stage shows while the teacher's camera and screen are off: the class's
 * stage image, else its thumbnail. Null when it has neither.
 */
export const stageImageUrl = async (
  req: PayloadRequest,
  webinar: Pick<Webinar, 'stageImage' | 'thumbnail'>,
): Promise<string | null> => {
  const id = relId(webinar.stageImage) ?? relId(webinar.thumbnail)
  if (!id) return null
  const media = await req.payload
    .findByID({ collection: 'media', id, depth: 0, overrideAccess: true, req })
    .catch((): null => null)
  return media?.url ?? null
}
