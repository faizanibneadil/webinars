import { toIds } from './toIds'

/**
 * The ids a save adds to a hasMany list. Only new picks are checked: someone picked earlier may
 * have changed role or be in the trash since, and the doc must still save, trash and restore.
 */
export const addedIds = (ids: number[], saved: unknown): number[] => {
  const before = new Set(toIds(saved))
  return ids.filter((id) => !before.has(id))
}
