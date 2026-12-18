'use server'

import { type ActionResult, fail, ok } from '@/lib/actionResult'

import { runAction, validId } from './context'

// Uploads come as FormData (field `file`, optional `alt`). Next accepts action bodies up to
// experimental.serverActions.bodySizeLimit (next.config.ts); the Media hook keeps the 5 MB
// limit for everyone but admins.

/** Upload a public image (course/class thumbnail). Returns the new media doc's id and URL. */
export async function uploadImage(
  form: FormData,
): Promise<ActionResult<{ id: number; url: string | null }>> {
  return runAction(async (req) => {
    const file = form?.get('file')
    if (!file || typeof file === 'string') return fail(400, 'Please choose an image file.')
    const alt = String(form.get('alt') ?? '').trim() || file.name
    const doc = await req.payload.create({
      collection: 'media',
      data: { alt, isPublic: true },
      file: {
        data: Buffer.from(await file.arrayBuffer()),
        mimetype: file.type || 'application/octet-stream',
        name: file.name,
        size: file.size,
      },
      depth: 0,
      overrideAccess: false,
      user: req.user,
      req,
    })
    return ok({ id: doc.id, url: doc.url ?? null })
  })
}

/** Staff or owner: show a class recording to students, or hide it. */
export async function setRecordingVisibility(
  id: number,
  showToStudents: boolean,
): Promise<ActionResult<{ id: number; showToStudents: boolean }>> {
  return runAction(async (req) => {
    const mediaId = validId(id)
    if (!mediaId) return fail(404, 'Not Found')
    const doc = await req.payload.update({
      collection: 'media',
      id: mediaId,
      data: { showToStudents: showToStudents === true },
      depth: 0,
      overrideAccess: false,
      user: req.user,
      req,
    })
    return ok({ id: doc.id, showToStudents: Boolean(doc.showToStudents) })
  })
}
