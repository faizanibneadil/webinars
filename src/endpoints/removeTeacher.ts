import type { Endpoint } from 'payload'

import { toResponse } from '../lib/endpointResponse'
import { removeTeacherAccess } from '../services/teachers'

// Admin: take teacher access away from someone (logic in src/services/teachers.ts).
//
//   POST /api/users/:id/remove-teacher   body { classes?: 'keep' | 'cancel' }
//     -> { ok, user, ended, cancelled }

export const removeTeacherEndpoint: Endpoint = {
  path: '/:id/remove-teacher',
  method: 'post',
  handler: async (req) => {
    const body = ((await req.json?.().catch(() => ({}))) ?? {}) as { classes?: unknown }
    return toResponse(await removeTeacherAccess(req, req.routeParams?.id, body))
  },
}
