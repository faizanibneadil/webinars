export const parseRelId = (v: unknown): number | null => {
  if (v === null || v === undefined) return null
  if (typeof v === 'object' && 'id' in (v as object)) return Number((v as { id: unknown }).id)
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}
