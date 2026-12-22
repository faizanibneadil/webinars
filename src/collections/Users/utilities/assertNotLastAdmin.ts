import { APIError, type PayloadRequest } from 'payload'

import { hasOtherAdmin } from './hasOtherAdmin'

export const assertNotLastAdmin = async (req: PayloadRequest, id: number | string) => {
  if (!(await hasOtherAdmin(req, id)))
    throw new APIError('At least one admin is required. Make another admin first.', 400, null, true)
}
