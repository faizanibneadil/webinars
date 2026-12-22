import type { Payload } from 'payload'

import type { RecordingImport } from '@/payload-types'
import { custom } from './bindings'

export const recordingFilename = (webinarId: number, recordingId: string) =>
  `recording-${webinarId}-${recordingId.replace(/[^a-zA-Z0-9-]/g, '')}.mp4`

export const findImportedRecording = async (payload: Payload, recordingId: string) => {
  const res = await payload.find({
    collection: 'media',
    where: { recordingId: { equals: recordingId } },
    // A recording in the trash must not be copied a second time
    trash: true,
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return res.docs[0] ?? null
}

export const findJob = async (payload: Payload, recordingId: string) => {
  const res = await payload.find({
    collection: 'recording-imports',
    where: { recordingId: { equals: recordingId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return (res.docs[0] as RecordingImport | undefined) ?? null
}

export const updateJob = (payload: Payload, id: number, data: Partial<RecordingImport>) =>
  payload.update({
    collection: 'recording-imports',
    id,
    data: data as any,
    depth: 0,
    overrideAccess: true,
  }) as Promise<RecordingImport>

/** Takes the job for this run. False when another run holds it or it is not pending. */
export const claimJob = async (
  payload: Payload,
  jobId: number,
  leaseMs: number,
): Promise<boolean> => {
  const now = Date.now()
  const d1 = custom(payload).d1
  if (d1) {
    // Atomic: only one run can move locked_until forward
    const res = await d1
      .prepare(
        `UPDATE recording_imports SET locked_until = ?1
         WHERE id = ?2 AND status = 'pending' AND (locked_until IS NULL OR locked_until < ?3)`,
      )
      .bind(now + leaseMs, jobId, now)
      .run()
    return (res.meta?.changes ?? 0) > 0
  }
  const job = (await payload
    .findByID({ collection: 'recording-imports', id: jobId, depth: 0, overrideAccess: true })
    .catch((): null => null)) as RecordingImport | null
  if (!job || job.status !== 'pending' || (job.lockedUntil ?? 0) >= now) return false
  await updateJob(payload, jobId, { lockedUntil: now + leaseMs })
  return true
}
