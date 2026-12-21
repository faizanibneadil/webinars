import type { Media } from '@/payload-types'

export const thumbOf = (m: unknown) =>
  m && typeof m === 'object' ? { id: (m as Media).id, url: (m as Media).url ?? null } : null
