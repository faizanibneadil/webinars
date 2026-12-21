import type { PayloadRequest } from 'payload'

/** Is there an admin other than `id`? */
export const hasOtherAdmin = async (req: PayloadRequest, id: number | string): Promise<boolean> => {
  const { totalDocs } = await req.payload.count({
    collection: 'users',
    overrideAccess: true,
    req,
    where: { and: [{ role: { equals: 'admin' } }, { id: { not_equals: id } }] },
  })
  return totalDocs > 0
}
