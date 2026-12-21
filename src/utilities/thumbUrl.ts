export const thumbUrl = (m: unknown): string | null =>
  m && typeof m === 'object' ? ((m as { url?: string | null }).url ?? null) : null
