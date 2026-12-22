import type { CollectionBeforeDeleteHook } from 'payload'

import { assertNoClasses } from '../utilities/assertNoClasses'

/**
 * A course with classes, in the trash or not, can't be deleted permanently: a class restored
 * later would have lost its access rules. Otherwise its enrollments are removed with it.
 */
export const blockDeleteWithClasses: CollectionBeforeDeleteHook = async ({ id, req }) => {
  await assertNoClasses(req, id, { trash: true })
  // Its enrollments mean nothing any more (done before the delete, while they still point here)
  await req.payload.delete({
    collection: 'enrollments',
    where: { course: { equals: id } },
    trash: true,
    overrideAccess: true,
    req,
  })
}
