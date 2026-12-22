import type { CollectionAfterChangeHook } from 'payload'

import { closeMeeting } from '../utilities/closeMeeting'

/** After a restore, starting the class opens the meeting again. */
export const closeMeetingAfterTrash: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  req,
}) => {
  if (doc.deletedAt && !previousDoc?.deletedAt) await closeMeeting(req, doc.meetingId)
  return doc
}
