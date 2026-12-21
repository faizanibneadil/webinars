import type { Payload } from 'payload'

import type { Media, User } from '@/payload-types'
import { andWhere } from './andWhere'
import { asUser } from './asUser'

/**
 * Recordings the student may watch: the teacher switched on "Show to students", and for a
 * class open to everyone the student joined it (see recordingStudentWhere; the media read
 * access applies the rule, so lists, counts and the file URL all agree).
 */
export const findRecordings = async (
  payload: Payload,
  user: User,
  opts: { webinarId?: number; limit?: number; id?: number } = {},
): Promise<Media[]> => {
  const res = await payload.find({
    collection: 'media',
    where: andWhere(
      { webinar: { exists: true } },
      { showToStudents: { equals: true } },
      opts.webinarId ? { webinar: { equals: opts.webinarId } } : null,
      opts.id ? { id: { equals: opts.id } } : null,
    ),
    sort: '-createdAt',
    limit: opts.limit ?? 200,
    depth: 1,
    pagination: false,
    ...(await asUser(user)),
  })
  // Defensive: depth 1 must have given us the class; drop anything unlinked
  return res.docs.filter((m) => m.webinar && typeof m.webinar === 'object')
}
