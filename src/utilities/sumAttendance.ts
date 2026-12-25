import type { Attendance } from '@/payload-types'

/**
 * One person's joins of one class as a single line (at least one join). Time they were
 * connected twice at once (phone and laptop, or a reconnect) counts once.
 */
export const sumAttendance = (joins: Pick<Attendance, 'joinedAt' | 'leftAt'>[]) => {
  const now = Date.now()
  const spans = joins
    .map((j) => ({
      start: new Date(j.joinedAt).getTime(),
      end: j.leftAt ? new Date(j.leftAt).getTime() : now,
    }))
    .sort((a, b) => a.start - b.start)
  let ms = 0
  let countedUntil = -Infinity
  for (const { start, end } of spans) {
    ms += Math.max(0, end - Math.max(start, countedUntil))
    countedUntil = Math.max(countedUntil, end)
  }
  return {
    firstJoin: new Date(spans[0].start).toISOString(),
    /** When they were last seen in the class (now, while they are in it) */
    lastSeen: new Date(countedUntil).toISOString(),
    minutes: Math.round(ms / 60_000),
    joins: joins.length,
    inClass: joins.some((j) => !j.leftAt),
  }
}
