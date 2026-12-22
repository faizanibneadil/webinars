import type { CollectionAfterChangeHook, PayloadRequest } from 'payload'

import type { Media } from '@/payload-types'
import { moveToTrash } from '@/utilities/moveToTrash'
import { relId } from '@/utilities/relId'

/** Image fields that point at plain public images (classes also have a stage image). */
const IMAGE_FIELDS = ['thumbnail', 'stageImage'] as const

/** Every place an image can still be in use. */
const USES = [
  { collection: 'courses', field: 'thumbnail' },
  { collection: 'webinars', field: 'thumbnail' },
  { collection: 'webinars', field: 'stageImage' },
] as const

const stillUsed = async (req: PayloadRequest, id: number) => {
  for (const { collection, field } of USES) {
    const { totalDocs } = await req.payload.count({
      collection,
      where: { [field]: { equals: id } },
      trash: true,
      overrideAccess: true,
      req,
    })
    if (totalDocs) return true
  }
  return false
}

/**
 * When a course/class thumbnail or a class's stage image is replaced, move the old image to the
 * trash if nothing else uses it (a class or course in the trash still counts). Only plain public images are removed (never recordings).
 * Best effort: errors are logged.
 */
export const removeReplacedImages: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  operation,
  req,
}) => {
  if (operation !== 'update') return doc
  for (const field of IMAGE_FIELDS) {
    const oldId = relId(previousDoc?.[field])
    if (!oldId || oldId === relId(doc[field])) continue
    try {
      const old: Media | null = await req.payload
        .findByID({ collection: 'media', id: oldId, depth: 0, overrideAccess: true, req })
        .catch((): null => null)
      if (!old || !old.isPublic || relId(old.webinar) || old.recordingId) continue
      if (await stillUsed(req, oldId)) continue
      await moveToTrash(req, 'media', oldId, { overrideAccess: true })
    } catch (err) {
      req.payload.logger.warn({ err: String(err), media: oldId, msg: 'Could not remove old image' })
    }
  }
  return doc
}
