import { APIError, type PayloadRequest } from 'payload'

/** Throws while the course has classes (`trash`: also count classes that are in the trash). */
export const assertNoClasses = async (
  req: PayloadRequest,
  courseId: number | string,
  { trash = false } = {},
) => {
  const { totalDocs } = await req.payload.count({
    collection: 'webinars',
    where: { course: { equals: courseId } },
    trash,
    overrideAccess: true,
    req,
  })
  if (totalDocs) {
    throw new APIError(
      `This course still has ${totalDocs} class(es)${trash ? ', counting the trash' : ''}. Delete them or move them out of the course first.`,
      400,
      undefined,
      true,
    )
  }
}
