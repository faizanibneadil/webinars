import type { PayloadRequest, Where } from 'payload'

/** Does the webinar with this id match `where`? (false when there is no rule) */
export const matchesWebinar = async (
  req: PayloadRequest,
  webinarId: number | string,
  where: Where | null,
): Promise<boolean> => {
  if (!where) return false
  const { totalDocs } = await req.payload.count({
    collection: 'webinars',
    where: { and: [{ id: { equals: Number(webinarId) } }, where] },
    overrideAccess: true,
    req,
  })
  return totalDocs > 0
}
