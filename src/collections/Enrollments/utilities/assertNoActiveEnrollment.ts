import type { PayloadRequest } from 'payload'

import { fail } from '@/utilities/fail'
import { relId } from '@/utilities/relId'

/** Throws when the student already has an enrollment (not in the trash) for this course or class. */
export const assertNoActiveEnrollment = async (
  req: PayloadRequest,
  target: { student?: unknown; course?: unknown; webinar?: unknown },
) => {
  const course = relId(target.course)
  const { totalDocs } = await req.payload.count({
    collection: 'enrollments',
    where: {
      and: [
        { student: { equals: relId(target.student) } },
        course ? { course: { equals: course } } : { webinar: { equals: relId(target.webinar) } },
      ],
    },
    overrideAccess: true,
    req,
  })
  if (totalDocs) {
    fail(req, 'enrollments', 'student', 'This student already has an enrollment here.')
  }
}
