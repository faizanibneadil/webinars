import type { PayloadRequest } from 'payload'

import { parseRelId } from './parseRelId'
import { sumAttendance } from './sumAttendance'

/** Attendance of a class for its staff: one line per student, first to join on top. */
export const findClassAttendance = async (req: PayloadRequest, webinarId: number) => {
  // Every row: students who reconnect a lot can fill thousands in one class
  const { docs } = await req.payload.find({
    collection: 'attendance',
    where: { webinar: { equals: webinarId } },
    sort: 'joinedAt',
    limit: 0,
    depth: 0,
    pagination: false,
    select: { student: true, joinedAt: true, leftAt: true },
    req,
    overrideAccess: false,
  })
  const byStudent = new Map<number, typeof docs>()
  for (const row of docs) {
    const id = parseRelId(row.student)
    if (id === null) continue
    const rows = byStudent.get(id)
    if (rows) rows.push(row)
    else byStudent.set(id, [row])
  }
  return [...byStudent].map(([studentId, rows]) => ({ studentId, ...sumAttendance(rows) }))
}
