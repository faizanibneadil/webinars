import type { FieldAccess } from 'payload'

import { checkIsAdmin } from './utilities'

export const isAdminField: FieldAccess = ({ req: { user } }) => checkIsAdmin(user)
