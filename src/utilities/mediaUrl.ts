import type { Media } from '@/payload-types'

export const mediaUrl = (m: unknown): string | null => {
  if (!m || typeof m !== 'object') return null
  return (m as Media).url ?? null
}
