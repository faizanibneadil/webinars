import type { Payload } from 'payload'

import type { RecordingImport, Webinar } from '@/payload-types'
import { relId } from '@/utilities/relId'
import { findImportedRecording, updateJob } from './importJobs'
import type { RunResult } from './runImportJob'

/** Creates the media entry for a copied file (idempotent by recording id). */
export const finishJob = async (
  payload: Payload,
  job: RecordingImport,
  key: string,
  size: number,
): Promise<RunResult> => {
  const webinarId = relId(job.webinar)!
  const raced = await findImportedRecording(payload, job.recordingId)
  let mediaId = raced?.id
  if (!mediaId) {
    const webinar = (await payload
      .findByID({
        collection: 'webinars',
        id: webinarId,
        depth: 0,
        trash: true,
        overrideAccess: true,
      })
      .catch((): null => null)) as Webinar | null
    if (!webinar) {
      await updateJob(payload, job.id, {
        status: 'failed',
        lastError: 'webinar deleted',
        lockedUntil: null,
      })
      return { jobId: job.id, status: 'failed', reason: 'webinar deleted' }
    }
    const started = job.startedTime ? new Date(job.startedTime) : new Date()
    const when = Number.isNaN(started.getTime()) ? new Date() : started
    const now = new Date().toISOString()
    // db.create: the file is already in R2, so skip Payload's upload pipeline
    const doc = await payload.db.create({
      collection: 'media',
      data: {
        alt: `Recording: ${webinar.title} (${when.toISOString().slice(0, 16).replace('T', ' ')} UTC)`,
        filename: key,
        mimeType: 'video/mp4',
        filesize: size,
        owner: relId(webinar.host),
        webinar: webinar.id,
        showToStudents: false,
        isPublic: false,
        recordingId: job.recordingId,
        recordingDuration: job.recordingDuration ?? null,
        createdAt: now,
        updatedAt: now,
      },
    })
    mediaId = Number(doc.id)
  }
  await updateJob(payload, job.id, {
    status: 'done',
    media: mediaId,
    lockedUntil: null,
    lastError: null,
    uploadId: null,
    parts: null,
  })
  return { jobId: job.id, recordingId: job.recordingId, status: 'imported', mediaId }
}
