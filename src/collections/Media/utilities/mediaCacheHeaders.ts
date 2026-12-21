import type { UploadConfig } from 'payload'

/**
 * Runs before the R2 file handler (which copies these headers into its response). Only
 * public images may be kept by shared caches; recordings and other protected files must
 * never be stored by a browser or proxy cache. Returns nothing, so the next handler serves
 * the file. When Payload gives no document (e.g. an admin read), we assume protected.
 */
export const mediaCacheHeaders: NonNullable<UploadConfig['handlers']>[number] = (
  _req,
  { doc, headers },
) => {
  const isPublic = Boolean(doc && (doc as { isPublic?: boolean | null }).isPublic)
  headers.set('Cache-Control', isPublic ? 'public, max-age=3600' : 'private, no-store')
  return undefined
}
