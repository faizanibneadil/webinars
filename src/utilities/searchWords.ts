export const searchWords = (q: string | null | undefined) =>
  (q ?? '').trim().slice(0, 100).toLowerCase().split(/\s+/).filter(Boolean)
