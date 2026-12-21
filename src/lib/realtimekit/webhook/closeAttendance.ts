import type { PayloadRequest } from 'payload'

import type { D1Like } from '@/db/d1Of'

/** Marks the user's open join record as left (left webhook). Returns what happened. */
export const closeAttendance = async (
  req: PayloadRequest,
  d1: D1Like | null,
  a: { userId: number; webinarId: number; leftAt: string; peerId: string | null },
): Promise<string> => {
  if (d1) {
    // The newest open row of this connection (or an old row without a peer id)
    const res = await d1
      .prepare(
        `UPDATE attendance SET left_at = ?1, updated_at = ?2
         WHERE id = (
           SELECT id FROM attendance
           WHERE webinar_id = ?3 AND student_id = ?4 AND left_at IS NULL
             AND (?5 IS NULL OR peer_id = ?5 OR peer_id IS NULL)
           ORDER BY joined_at DESC LIMIT 1
         )`,
      )
      .bind(a.leftAt, new Date().toISOString(), a.webinarId, a.userId, a.peerId)
      .run()
    return (res.meta?.changes ?? 0) > 0 ? 'left' : 'no open row'
  }
  const open = await req.payload.find({
    collection: 'attendance',
    where: {
      and: [
        { webinar: { equals: a.webinarId } },
        { student: { equals: a.userId } },
        { leftAt: { exists: false } },
        ...(a.peerId
          ? [{ or: [{ peerId: { equals: a.peerId } }, { peerId: { exists: false } }] }]
          : []),
      ],
    },
    sort: '-joinedAt',
    limit: 1,
    depth: 0,
    pagination: false,
    overrideAccess: true,
    select: { peerId: true },
    req,
  })
  const row = open.docs[0]
  if (!row) return 'no open row'
  await req.payload.update({
    collection: 'attendance',
    id: row.id,
    data: { leftAt: a.leftAt },
    overrideAccess: true,
    depth: 0,
    select: { peerId: true },
    req,
  })
  return 'left'
}
