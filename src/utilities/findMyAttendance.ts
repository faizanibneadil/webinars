import type { Payload } from 'payload'

import type { Attendance, User, Webinar } from '@/payload-types'
import { asUser } from './asUser'
import { sumAttendance } from './sumAttendance'

/** The student's own attendance, one line per class (all joins together), newest first. */
export const findMyAttendance = async (payload: Payload, user: User) => {
  const res = await payload.find({
    collection: 'attendance',
    where: { student: { equals: user.id } },
    limit: 0,
    depth: 1,
    pagination: false,
    ...(await asUser(user)),
  })
  const classes = new Map<number, { webinar: Webinar; rows: Attendance[] }>()
  for (const row of res.docs as Attendance[]) {
    if (!row.webinar || typeof row.webinar !== 'object') continue
    const seen = classes.get(row.webinar.id)
    if (seen) seen.rows.push(row)
    else classes.set(row.webinar.id, { webinar: row.webinar, rows: [row] })
  }
  return [...classes.values()]
    .map(({ webinar, rows }) => ({ webinar, ...sumAttendance(rows) }))
    .sort((x, y) => (x.firstJoin < y.firstJoin ? 1 : -1))
}
