export const joinOf = (mode: unknown): 'open' | 'ask' | null =>
  mode === 'all' ? 'open' : mode === 'enrollment' ? 'ask' : null
