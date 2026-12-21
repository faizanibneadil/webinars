import type { Where } from 'payload'

/** Students never see draft webinars */
export const notDraftWhere: Where = { status: { not_equals: 'draft' } }
