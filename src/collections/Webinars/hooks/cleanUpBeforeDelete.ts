import type { CollectionBeforeDeleteHook } from 'payload'

/**
 * Before a webinar is deleted permanently: its enrollments, attendance and notes go with it, and its
 * recordings are kept but unlinked (still private: only the owner and admins see them).
 */
export const cleanUpBeforeDelete: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const { payload } = req
  // Unfinished recording copies are dropped too (R2 removes unfinished uploads after 7 days)
  for (const collection of [
    'enrollments',
    'attendance',
    'class-notes',
    'recording-imports',
  ] as const) {
    await payload.delete({
      collection,
      where: { webinar: { equals: id } },
      trash: true,
      overrideAccess: true,
      req,
    })
  }
  // No user on purpose: this is a system change, not the deleting user's media edit
  await payload.update({
    collection: 'media',
    where: { webinar: { equals: id } },
    data: { webinar: null, isPublic: false, showToStudents: false },
    trash: true,
    overrideAccess: true,
    depth: 0,
  })
}
