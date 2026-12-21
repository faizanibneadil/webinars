import type { Person } from '../people'

/**
 * The teacher whose camera is on the stage: the one sharing their screen, else the class
 * host, else (host not here) the first teacher with the camera on. Every client picks from
 * the same list in the same order, so everyone sees the same person.
 */
export const featuredPresenter = (
  people: Person[],
  hostId: number | null,
  sharer: Person | null,
): Person | null => {
  if (sharer) return sharer
  const teachers = people.filter((p) => p.presenter)
  return (
    teachers.find((p) => hostId !== null && p.appUserId === hostId) ??
    teachers.find((p) => p.video) ??
    teachers[0] ??
    null
  )
}
