import type { PayloadRequest } from 'payload'

import { d1Of } from '@/db/d1Of'

/**
 * Clears every stored token of a class (class ended or restarted). Participant ids are kept,
 * so the next join refreshes the token (1 call) instead of adding the participant again.
 */
export const clearClassTokens = async (req: PayloadRequest, webinarId: number) => {
  const d1 = d1Of(req)
  if (d1) {
    // One statement, whatever the class size
    await d1
      .prepare(
        'UPDATE realtime_participants SET token = NULL, expires_on = NULL WHERE webinar_id = ?1',
      )
      .bind(webinarId)
      .run()
    return
  }
  await req.payload.update({
    collection: 'realtime-participants',
    where: { webinarId: { equals: webinarId } },
    data: { token: null, expiresOn: null },
    overrideAccess: true,
    depth: 0,
    select: { key: true },
    req,
  })
}
