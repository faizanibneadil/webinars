import type { PayloadRequest } from 'payload'
import { ValidationError } from 'payload'

/**
 * Throws unless every id is an existing student account. One in the trash counts, so a class that
 * already picked them can still be saved. Runs in beforeChange, so a bad id
 * stops the save before anything is written (D1 has no transactions: a failed relation insert
 * would otherwise leave a half-applied save with the old picks already deleted).
 */
export const assertStudents = async (
  req: PayloadRequest,
  collection: 'courses' | 'webinars',
  userIds: number[],
) => {
  if (!userIds.length) return
  const unique = [...new Set(userIds)]
  const { totalDocs } = await req.payload.count({
    collection: 'users',
    where: { and: [{ id: { in: unique } }, { role: { equals: 'student' } }] },
    trash: true,
    overrideAccess: true,
    req,
  })
  if (totalDocs !== unique.length) {
    throw new ValidationError({
      collection,
      errors: [
        {
          path: 'selectedStudents',
          message:
            'Some picked people are not students (or no longer exist). Remove them and save again.',
        },
      ],
      req,
    })
  }
}
