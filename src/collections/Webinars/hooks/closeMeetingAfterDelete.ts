import type { CollectionAfterDeleteHook } from 'payload'

import { closeMeeting } from '../utilities/closeMeeting'

export const closeMeetingAfterDelete: CollectionAfterDeleteHook = ({ doc, req }) =>
  closeMeeting(req, doc?.meetingId)
