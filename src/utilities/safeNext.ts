/** Only allow same-site relative paths as a post-login target. */
export const safeNext = (next: unknown): string | null => {
  if (typeof next !== 'string') return null
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return null
  return next
}
