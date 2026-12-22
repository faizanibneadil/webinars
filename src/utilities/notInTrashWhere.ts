import type { Where } from 'payload'

/** Payload hides trashed docs from its own queries; access rules and joins need this. */
export const notInTrashWhere: Where = { deletedAt: { exists: false } }
