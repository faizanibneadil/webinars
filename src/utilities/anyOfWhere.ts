import type { Where } from 'payload'

/** `{ or: parts }` without the empty parts; false when nothing is left (matches no doc) */
export const anyOfWhere = (...parts: (Where | null)[]): Where | false => {
  const list = parts.filter(Boolean) as Where[]
  if (!list.length) return false
  return list.length === 1 ? list[0] : { or: list }
}
