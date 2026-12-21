import type { CollectionBeforeDeleteHook } from 'payload'
import { APIError } from 'payload'

/**
 * A course with classes can't be deleted: the classes would lose their access rules.
 * Otherwise its enrollments are removed with it.
 */
export const blockDeleteWithClasses: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const { totalDocs } = await req.payload.count({
    collection: 'webinars',
    where: { course: { equals: id } },
    overrideAccess: true,
    req,
  })
  if (totalDocs) {
    throw new APIError(
      `This course still has ${totalDocs} class(es). Delete them or move them out of the course first.`,
      400,
      undefined,
      true,
    )
  }
  // Its enrollments mean nothing any more (done before the delete, while they still point here)
  await req.payload.delete({
    collection: 'enrollments',
    where: { course: { equals: id } },
    overrideAccess: true,
    req,
  })
}
