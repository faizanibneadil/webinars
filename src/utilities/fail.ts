import type { PayloadRequest } from 'payload'
import { ValidationError } from 'payload'

/** Stops a save with a form error on one field */
export const fail = (req: PayloadRequest, collection: string, path: string, message: string) => {
  throw new ValidationError({ collection, errors: [{ path, message }], req })
}
