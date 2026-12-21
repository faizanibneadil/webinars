import type { Payload } from 'payload'

import type { Attendance, User, Webinar } from '@/payload-types'
import { asUser } from './asUser'

export type AttendanceLine = {
  webinar: Webinar
  firstJoin: string
  minutes: number
  joins: number
  inClass: boolean
}

const minutesBetween = (a: string, b?: string | null) => {
  const end = b ? new Date(b).getTime() : Date.now()
  return Math.max(0, Math.round((end - new Date(a).getTime()) / 60_000))
}

/** The student's own attendance, one line per class (all joins added up), newest first. */
export const findMyAttendance = async (payload: Payload, user: User) => {
  const res = await payload.find({
    collection: 'attendance',
    where: { student: { equals: user.id } },
    sort: '-joinedAt',
    limit: 1000,
    depth: 1,
    pagination: false,
    ...(await asUser(user)),
  })
  const lines = new Map<number, AttendanceLine>()
  for (const a of res.docs as Attendance[]) {
    if (!a.webinar || typeof a.webinar !== 'object') continue
    const id = a.webinar.id
    const line = lines.get(id) ?? {
      webinar: a.webinar,
      firstJoin: a.joinedAt,
      minutes: 0,
      joins: 0,
      inClass: false,
    }
    line.minutes += minutesBetween(a.joinedAt, a.leftAt)
    line.joins += 1
    if (!a.leftAt) line.inClass = true
    if (a.joinedAt < line.firstJoin) line.firstJoin = a.joinedAt
    lines.set(id, line)
  }
  return [...lines.values()].sort((x, y) => (x.firstJoin < y.firstJoin ? 1 : -1))
}
