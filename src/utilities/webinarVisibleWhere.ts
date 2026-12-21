import type { Where } from 'payload'

import type { AccessScope } from './getAccessScope'
import { notDraftWhere } from './notDraftWhere'
import { webinarAccessWhere } from './webinarAccessWhere'

/** Webinars the user may see in lists: the ones they can join, plus ones open for enrollment */
export const webinarVisibleWhere = (scope: AccessScope): Where => ({
  or: [
    webinarAccessWhere(scope),
    { and: [notDraftWhere, { accessMode: { equals: 'enrollment' } }] },
  ],
})
