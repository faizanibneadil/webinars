import type { Payload } from 'payload'

import type { Webinar } from '@/payload-types'
import type { RtkRecording } from '@/lib/realtimekit/api/recordings'
import { findImportedRecording, findJob, updateJob } from './importJobs'
import { relId } from '@/utilities/relId'

export type QueueResult =
  | { status: 'exists'; mediaId: number }
  | { status: 'queued'; jobId: number }
  | { status: 'skipped'; reason: string }

/**
 * Creates (or refreshes) the copy job for one UPLOADED recording. Fast: no download here.
 * A job that failed for good is started again (fresh attempts, fresh download URL).
 */
export const queueRecordingImport = async (
  payload: Payload,
  webinar: Pick<Webinar, 'id'>,
  recording: Pick<
    RtkRecording,
    'id' | 'status' | 'download_url' | 'file_size' | 'recording_duration' | 'started_time'
  >,
): Promise<QueueResult> => {
  if (recording.status !== 'UPLOADED')
    return { status: 'skipped', reason: `status ${recording.status}` }

  const existing = await findImportedRecording(payload, recording.id)
  if (existing) return { status: 'exists', mediaId: existing.id }

  const fresh = {
    downloadUrl: recording.download_url || null,
    fileSize: Number(recording.file_size) || null,
    recordingDuration: recording.recording_duration ?? null,
    startedTime: recording.started_time ?? null,
  }
  let job = await findJob(payload, recording.id)
  if (job) {
    if (job.status === 'done' && relId(job.media))
      return { status: 'exists', mediaId: relId(job.media)! }
    const restart = job.status !== 'pending'
    job = await updateJob(payload, job.id, {
      ...(fresh.downloadUrl ? { downloadUrl: fresh.downloadUrl } : {}),
      ...(restart ? { status: 'pending', attempts: 0, lastError: null } : {}),
    })
    return { status: 'queued', jobId: job.id }
  }
  if (!fresh.downloadUrl) return { status: 'skipped', reason: 'no download url' }
  try {
    const created = await payload.create({
      collection: 'recording-imports',
      data: {
        recordingId: recording.id,
        webinar: webinar.id,
        status: 'pending',
        ...fresh,
        nextPart: 1,
        attempts: 0,
      },
      depth: 0,
      overrideAccess: true,
    })
    return { status: 'queued', jobId: created.id }
  } catch (err) {
    // A parallel delivery created it first (recordingId is unique)
    const raced = await findJob(payload, recording.id)
    if (raced) return { status: 'queued', jobId: raced.id }
    throw err
  }
}
