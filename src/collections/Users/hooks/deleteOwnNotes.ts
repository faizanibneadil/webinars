import type { CollectionBeforeDeleteHook } from 'payload'

/** A permanently deleted account takes its private class notes with it (nobody else could read them). */
export const deleteOwnNotes: CollectionBeforeDeleteHook = async ({ id, req }) => {
  await req.payload.delete({
    collection: 'class-notes',
    where: { student: { equals: id } },
    overrideAccess: true,
    req,
  })
}
