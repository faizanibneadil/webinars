import type { PayloadRequest } from 'payload'

import { fail } from '@/lib/actionResult'
import type { Webinar } from '@/payload-types'
import { loadWebinar } from './loadWebinar'
import { webinarRole } from '@/utilities/webinarRole'

/** The webinar when req.user may run it (host, co-host, course staff, admin). */
export const requireStaff = async (
  req: PayloadRequest,
  id: unknown,
): Promise<{ ok: false; failure: ReturnType<typeof fail> } | { ok: true; webinar: Webinar }> => {
  if (!req.user) return { ok: false, failure: fail(401, 'Please log in.') }
  const webinar = await loadWebinar(req, id)
  if (!webinar) return { ok: false, failure: fail(404, 'Webinar not found.') }
  if (!(await webinarRole(req, webinar)).presenter) {
    return { ok: false, failure: fail(403, 'Only the host, co-hosts or an admin can do this.') }
  }
  return { ok: true, webinar }
}
