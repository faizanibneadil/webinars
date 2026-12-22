import type { CollectionBeforeChangeHook } from 'payload'
import { APIError } from 'payload'

import { isTrashAttempt } from '@/utilities/isTrashAttempt'

/** Ending the class first stops its recording and closes attendance properly. */
export const blockTrashWhileLive: CollectionBeforeChangeHook = ({ data, originalDoc }) => {
  if (isTrashAttempt(data) && !originalDoc?.deletedAt && originalDoc?.status === 'live')
    throw new APIError('This class is live. End it first, then delete it.', 400, null, true)
  return data
}
