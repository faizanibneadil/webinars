import type { CollectionBeforeChangeHook } from 'payload'
import { APIError } from 'payload'

/** Context flag for the start and end steps, the only code that may make a class live or ended. */
export const LIVE_STATUS_STEP = 'liveStatusStep'

/**
 * A page opened before the class started still offers "Move back to draft" and "Cancel". Saving
 * that would hide a running class from students while its room and recording stay open. Admins
 * are held to this too: they end a class the same way. Server code without a user is not checked.
 */
export const protectLiveStatus: CollectionBeforeChangeHook = ({
  data,
  originalDoc,
  operation,
  req,
  context,
}) => {
  const from = originalDoc?.status
  const to = data.status
  if (operation !== 'update' || !req.user || context[LIVE_STATUS_STEP] || !to || to === from)
    return data
  const refuse = (message: string) => {
    throw new APIError(message, 409, null, true)
  }
  if (from === 'live') refuse('This class is live now. Reload the page, then end it first.')
  if (from === 'ended') refuse('This class has already ended. Reload the page to see it.')
  if (to === 'live' || to === 'ended') refuse('Use “Start class” and “End class” for this.')
  return data
}
