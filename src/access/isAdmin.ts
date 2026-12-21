import type { Access } from 'payload'

import { checkIsAdmin } from './utilities'

export const isAdmin: Access = ({ req: { user } }) => checkIsAdmin(user)
