import type { EnrollState, MyEnrollments } from './getMyEnrollments'

/** "Needs approval" state of an item, or null when it is open to the student. */
export const enrollState = (
  kind: 'course' | 'webinar',
  item: { id: number; accessMode?: string | null },
  mine: MyEnrollments,
): EnrollState | 'none' | null => {
  if (item.accessMode !== 'enrollment') return null
  return (kind === 'course' ? mine.courses : mine.webinars).get(item.id) ?? 'none'
}
