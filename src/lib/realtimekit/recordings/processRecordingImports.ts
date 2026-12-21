import type { Payload } from 'payload'

import { runImportJob, type RunResult } from './runImportJob'

/** Runs pending copy jobs one by one until `deadline`. */
export const processRecordingImports = async (
  payload: Payload,
  opts: { deadline: number; jobIds?: number[]; webinarId?: number },
): Promise<RunResult[]> => {
  const pending = await payload.find({
    collection: 'recording-imports',
    where: {
      and: [
        { status: { equals: 'pending' } },
        ...(opts.jobIds ? [{ id: { in: opts.jobIds } }] : []),
        ...(opts.webinarId ? [{ webinar: { equals: opts.webinarId } }] : []),
      ],
    },
    sort: 'createdAt',
    limit: 20,
    depth: 0,
    overrideAccess: true,
  })
  const results: RunResult[] = []
  for (const job of pending.docs) {
    if (Date.now() >= opts.deadline) break
    results.push(await runImportJob(payload, job.id, opts.deadline))
  }
  return results
}
