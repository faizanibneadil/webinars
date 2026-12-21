import { searchWords } from './searchWords'

/** Same rule as the database `like` (every word in one field), but with literal text. */
export const matchesSearch = (doc: object, q: string | null | undefined, fields: string[]) => {
  const words = searchWords(q)
  if (!words.length) return true
  return fields.some((f) => {
    const value = (doc as Record<string, unknown>)[f]
    if (typeof value !== 'string') return false
    const text = value.toLowerCase()
    return words.every((w) => text.includes(w))
  })
}
