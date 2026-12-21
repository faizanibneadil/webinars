import type { CollectionAfterChangeHook } from 'payload'

import { clearAccessScope } from '@/utilities/clearAccessScope'

/** Access depends on enrollments, so drop any cached access info for this request */
export const resetAccessScope: CollectionAfterChangeHook = ({ doc, req }) => {
  clearAccessScope(req)
  return doc
}
