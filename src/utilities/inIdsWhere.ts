import type { Where } from 'payload'

/** `{ field in ids }`, or null when the list is empty (so it can be skipped) */
export const inIdsWhere = (field: string, list: number[]): Where | null =>
  list.length ? { [field]: { in: list } } : null
