import type { CollectionBeforeChangeHook } from 'payload'

import { checkIsAdmin } from '@/access/utilities'
import { canManageWebinar } from '@/utilities/canManageWebinar'
import { fail } from '@/utilities/fail'
import { relId } from '@/utilities/relId'

/** Upload size limit for everyone but admins (recordings are written by server code, not here) */
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

export const enforceMedia: CollectionBeforeChangeHook = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  // A new file would take the old one's place, and nobody could bring that one back
  if (operation === 'update' && req.file) {
    fail(req, 'media', 'file', 'A saved file cannot be replaced. Upload the new one separately.')
  }

  const isAdmin = checkIsAdmin(req.user)
  const size = Number(req.file?.size ?? data.filesize ?? 0)
  if (req.user && !isAdmin && req.file && size > MAX_UPLOAD_BYTES) {
    fail(req, 'media', 'file', 'Files must be under 5 MB.')
  }

  if (operation === 'update' && originalDoc && req.user && !isAdmin) {
    const isOwner = relId(originalDoc.owner) === Number(req.user.id)
    if (!isOwner) {
      // Webinar staff who don't own the file may only change "Show to students" (and alt text)
      data.webinar = relId(originalDoc.webinar)
      data.isPublic = Boolean(originalDoc.isPublic)
    }
    // Public is chosen at upload. Later only an admin can turn it on: a private file may be a
    // class recording, also one that was unlinked from its class before.
    if (!originalDoc.isPublic || relId(originalDoc.webinar)) data.isPublic = false
  }

  const webinar = relId(data.webinar !== undefined ? data.webinar : originalDoc?.webinar)
  const changed = data.webinar !== undefined && webinar !== relId(originalDoc?.webinar)
  if (webinar && changed && req.user && !isAdmin) {
    if (!(await canManageWebinar(req, webinar))) {
      fail(req, 'media', 'webinar', 'You can only link files to a webinar you run.')
    }
  }
  // Recordings are never public
  if (webinar) data.isPublic = false
  return data
}
