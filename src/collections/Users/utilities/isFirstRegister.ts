import type { PayloadRequest } from 'payload'

/** Is this the admin panel's "create first user" request? */
export const isFirstRegister = (req: PayloadRequest): boolean =>
  Boolean(req.pathname?.replace(/\/+$/, '').endsWith('/users/first-register'))
