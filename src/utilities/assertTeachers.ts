import type { PayloadRequest } from 'payload'
import { ValidationError } from 'payload'

/** Throws unless every id is an admin or an approved teacher (in the trash counts, as in assertStudents) */
export const assertTeachers = async (
  req: PayloadRequest,
  collection: 'courses' | 'webinars',
  path: string,
  userIds: number[],
) => {
  if (!userIds.length) return
  const unique = [...new Set(userIds)]
  const { totalDocs } = await req.payload.count({
    collection: 'users',
    where: {
      and: [
        { id: { in: unique } },
        {
          or: [
            { role: { equals: 'admin' } },
            { and: [{ role: { equals: 'teacher' } }, { teacherStatus: { equals: 'approved' } }] },
          ],
        },
      ],
    },
    trash: true,
    overrideAccess: true,
    req,
  })
  if (totalDocs !== unique.length) {
    throw new ValidationError({
      collection,
      errors: [{ path, message: 'Only approved teachers (or admins) can be chosen here.' }],
      req,
    })
  }
}
