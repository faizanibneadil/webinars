import type { Access } from 'payload'

import { checkCanTeach } from './utilities'

export const isAdminOrApprovedTeacher: Access = ({ req: { user } }) => checkCanTeach(user)
