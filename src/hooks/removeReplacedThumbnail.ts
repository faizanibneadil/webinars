import type { CollectionAfterChangeHook } from 'payload'

import type { Media } from '@/payload-types'
import { relId } from '@/utilities/relId'

/**
 * When a course/class thumbnail is replaced, delete the old image if nothing else uses it.
 * Only plain public images are removed (never recordings). Best effort: errors are logged.
 */
export const removeReplacedThumbnail: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  operation,
  req,
}) => {
  if (operation !== 'update') return doc
  const oldId = relId(previousDoc?.thumbnail)
  if (!oldId || oldId === relId(doc.thumbnail)) return doc
  try {
    const old: Media | null = await req.payload
      .findByID({ collection: 'media', id: oldId, depth: 0, overrideAccess: true, req })
      .catch((): null => null)
    if (!old || !old.isPublic || relId(old.webinar) || old.recordingId) return doc
    for (const collection of ['courses', 'webinars'] as const) {
      const { totalDocs } = await req.payload.count({
        collection,
        where: { thumbnail: { equals: oldId } },
        overrideAccess: true,
        req,
      })
      if (totalDocs) return doc
    }
    await req.payload.delete({ collection: 'media', id: oldId, overrideAccess: true, req })
  } catch (err) {
    req.payload.logger.warn({
      err: String(err),
      media: oldId,
      msg: 'Could not remove old thumbnail',
    })
  }
  return doc
}
