import { relId } from './relId'

/** The ids of a hasMany relationship value (plain ids or populated docs) */
export const toIds = (value: unknown): number[] =>
  Array.isArray(value) ? (value.map(relId).filter((v) => v !== null) as number[]) : []
