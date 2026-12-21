/** The id of a relationship value, whether it is a plain id or a populated doc */
export const relId = (value: unknown): number | null => {
  if (value === null || value === undefined) return null
  if (typeof value === 'object') {
    const id = (value as { id?: unknown }).id
    return id === undefined || id === null ? null : Number(id)
  }
  return Number(value)
}
