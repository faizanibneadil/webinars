'use server'

import { type ActionResult, fail, ok } from '@/lib/actionResult'
import { canAccessWebinar } from '@/utilities/canAccessWebinar'
import { findMyNote } from '@/utilities/findMyNote'

import { runAction, validId } from './context'

/** The caller's own note for a class ('' when there is none yet). */
export async function loadNote(webinar: number): Promise<ActionResult<{ text: string }>> {
  return runAction(async (req) => {
    const webinarId = validId(webinar)
    if (!webinarId) return fail(404, 'Not Found')
    const note = await findMyNote(req, webinarId)
    return ok({ text: note?.text ?? '' })
  })
}

/** Saves the caller's own note for a class. */
export async function saveNote(webinar: number, text: string): Promise<ActionResult<null>> {
  return runAction(async (req) => {
    const webinarId = validId(webinar)
    if (!webinarId) return fail(404, 'Not Found')
    if (typeof text !== 'string') return fail(400, 'Notes must be text.')

    const note = await findMyNote(req, webinarId)
    if (note) {
      // No class access check here: a student removed mid-class still keeps their last lines
      await req.payload.update({
        collection: 'class-notes',
        id: note.id,
        data: { text },
        depth: 0,
        overrideAccess: true,
        req,
      })
      return ok(null)
    }
    if (!(await canAccessWebinar(req, webinarId)))
      return fail(403, 'You do not have access to this class.')
    await req.payload.create({
      collection: 'class-notes',
      data: { student: req.user.id, webinar: webinarId, text },
      depth: 0,
      overrideAccess: true,
      req,
    })
    return ok(null)
  })
}
