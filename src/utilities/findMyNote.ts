import type { PayloadRequest } from 'payload'

/** The logged-in person's own note for a class, or null when they have not written one. */
export const findMyNote = async (req: PayloadRequest, webinarId: number) => {
  if (!req.user) return null
  const res = await req.payload.find({
    collection: 'class-notes',
    where: {
      and: [{ student: { equals: req.user.id } }, { webinar: { equals: webinarId } }],
    },
    select: { text: true },
    limit: 1,
    depth: 0,
    pagination: false,
    overrideAccess: false,
    user: req.user,
    req,
  })
  return res.docs[0] ?? null
}
