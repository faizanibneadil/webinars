import type { Where } from 'payload'

export const andWhere = (...parts: (Where | null | undefined)[]): Where | undefined => {
  const list = parts.filter(Boolean) as Where[]
  if (!list.length) return undefined
  return list.length === 1 ? list[0] : { and: list }
}
