import type { Payload } from 'payload'

import { relId } from '@/utilities/relId'

/** Short, staff-facing view of a webinar's copy jobs. */
export const listImportJobs = async (payload: Payload, webinarId: number) => {
  const res = await payload.find({
    collection: 'recording-imports',
    where: { webinar: { equals: webinarId } },
    sort: '-createdAt',
    limit: 50,
    depth: 0,
    overrideAccess: true,
  })
  return res.docs.map((j) => {
    const total = j.fileSize && j.partSize ? Math.ceil(j.fileSize / j.partSize) : null
    return {
      recordingId: j.recordingId,
      status: j.status,
      mediaId: relId(j.media),
      progress: j.status === 'done' ? 1 : total ? Math.max((j.nextPart ?? 1) - 1, 0) / total : 0,
      attempts: j.attempts ?? 0,
      lastError: j.lastError ?? null,
    }
  })
}
