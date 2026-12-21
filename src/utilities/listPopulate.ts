/**
 * What list pages need from related docs at depth 1: thumbnails (url) and people's names.
 * Keeps populated docs small (no relationship lists of hundreds of ids per row).
 */
export const listPopulate = {
  media: { url: true, filename: true, alt: true, isPublic: true, mimeType: true },
  users: { name: true, username: true },
} as const
