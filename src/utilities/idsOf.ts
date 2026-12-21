import { parseRelId } from './parseRelId'

export const idsOf = (list: unknown): number[] =>
  Array.isArray(list) ? (list.map(parseRelId).filter((v) => v !== null) as number[]) : []
