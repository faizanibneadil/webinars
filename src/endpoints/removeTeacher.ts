import type { Endpoint, PayloadRequest } from 'payload'

import { checkIsAdmin } from '../access'
import { activeHostedWhere } from '../lib/hostedClasses'
import type { Webinar } from '../payload-types'
import { endWebinar } from '../realtime/endpoints'
import { SKIP_MEETING_HOOK } from '../realtime/meeting'

// Admin: take teacher access away from someone (QA task 8 M1).
//
//   POST /api/users/:id/remove-teacher   body { classes?: 'keep' | 'cancel' }
//     -> { ok, user, ended, cancelled }
//
// The person becomes a student with teacherStatus "removed". With classes "cancel", their
// live classes are ended (everyone leaves the room) and their scheduled classes are
// cancelled, so students are never sent into a class with no one to run it. Drafts stay
// (students can't see them). Classes they only co-host keep their own host.

const json = (body: unknown, status = 200) => Response.json(body, { status })

export const removeTeacherEndpoint: Endpoint = {
  path: '/:id/remove-teacher',
  method: 'post',
  handler: async (req: PayloadRequest): Promise<Response> => {
    if (!req.user) return json({ error: 'Please log in.' }, 401)
    if (!checkIsAdmin(req.user)) return json({ error: 'Only an admin can do this.' }, 403)
    const id = Number(req.routeParams?.id)
    if (!Number.isInteger(id) || id <= 0) return json({ error: 'Unknown user.' }, 404)
    const body = (await req.json?.().catch(() => ({}))) as { classes?: unknown }
    const cancelClasses = body?.classes === 'cancel'

    const target = await req.payload
      .findByID({ collection: 'users', id, depth: 0, overrideAccess: true, req })
      .catch((): null => null)
    if (!target) return json({ error: 'Unknown user.' }, 404)
    if (target.role === 'admin') return json({ error: 'Admins are not teachers here.' }, 400)

    let ended = 0
    let cancelled = 0
    if (cancelClasses) {
      const { docs } = await req.payload.find({
        collection: 'webinars',
        where: activeHostedWhere([id]),
        limit: 500,
        depth: 0,
        overrideAccess: true,
        req,
      })
      for (const w of docs as Webinar[]) {
        if (w.status === 'live') {
          await endWebinar(req, w)
          ended++
        } else {
          await req.payload.update({
            collection: 'webinars',
            id: w.id,
            data: { status: 'cancelled' },
            depth: 0,
            overrideAccess: true,
            context: { [SKIP_MEETING_HOOK]: true },
            req,
          })
          cancelled++
        }
      }
    }
    // Then the access. (Classes first: a class can only be saved while its host is a teacher.)
    const user = await req.payload.update({
      collection: 'users',
      id,
      data: { teacherStatus: 'removed' },
      depth: 0,
      overrideAccess: false,
      user: req.user,
      req,
    })

    return json({
      ok: true,
      user: { id: user.id, role: user.role, teacherStatus: user.teacherStatus },
      ended,
      cancelled,
    })
  },
}
