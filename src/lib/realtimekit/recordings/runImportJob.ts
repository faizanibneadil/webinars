import type { Payload } from 'payload'

import type { RecordingImport, Webinar } from '@/payload-types'
import { relId } from '@/utilities/relId'
import { claimJob, findImportedRecording, recordingFilename, updateJob } from './importJobs'
import { custom, type R2Part } from './bindings'
import { getPartSize } from './partSize'
import { copyWhole, download, DownloadError, httpMetadata, sizedBody, totalFrom } from './download'
import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { getRecording } from '@/lib/realtimekit/api/recordings'

// Class recordings: RealtimeKit records into its own bucket and gives a download URL (valid 7
// days). We copy the file into the app's R2 bucket ("webinars" in production) and create a
// `media` entry linked to the webinar. It stays hidden from students (showToStudents=false)
// until the teacher allows it.
//
// Copies run as resumable jobs (collection `recording-imports`), never inside the webhook
// request: the webhook only queues the job and answers right away. The copy then runs
//   1. in the background of the webhook request (Workers waitUntil, ~30 s),
//   2. every 15 minutes from the cron trigger (custom-worker.ts, up to 15 min), and
//   3. when a teacher presses "sync" (POST /api/webinars/:id/recordings/sync).
// Big files are copied in parts (R2 multipart upload, HTTP Range requests). Each finished part
// is saved, so a run that stops (time budget, crash) continues where it left off.

/** After this many failed runs a job is marked failed (sync starts it again). */
export const MAX_ATTEMPTS = 8

export type RunResult = {
  jobId: number
  recordingId?: string
  status: 'imported' | 'partial' | 'busy' | 'retry' | 'failed' | 'exists'
  mediaId?: number
  reason?: string
}

/** Creates the media entry for a copied file (idempotent by recording id). */
const finishJob = async (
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
      .findByID({ collection: 'webinars', id: webinarId, depth: 0, overrideAccess: true })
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

/**
 * Works on one job until it is done or `deadline` (epoch ms) passes.
 * Safe to call from many places at once: only one run holds the job.
 */
export const runImportJob = async (
  payload: Payload,
  jobId: number,
  deadline: number,
): Promise<RunResult> => {
  const leaseMs = Math.max(deadline - Date.now(), 0) + 2 * 60_000
  if (!(await claimJob(payload, jobId, leaseMs))) return { jobId, status: 'busy' }

  let job = (await payload.findByID({
    collection: 'recording-imports',
    id: jobId,
    depth: 0,
    overrideAccess: true,
  })) as RecordingImport
  const webinarId = relId(job.webinar)!
  const key = recordingFilename(webinarId, job.recordingId)

  try {
    const imported = await findImportedRecording(payload, job.recordingId)
    if (imported) {
      await updateJob(payload, job.id, { status: 'done', media: imported.id, lockedUntil: null })
      return { jobId, recordingId: job.recordingId, status: 'exists', mediaId: imported.id }
    }
    const bucket = custom(payload).r2
    if (!bucket) throw new Error('no R2 bucket binding')
    if (!job.downloadUrl) throw new Error('no download url')

    // Already fully copied by an earlier run that stopped before creating the media entry
    const stored = await bucket.head(key).catch((): null => null)
    if (stored?.size && (!job.fileSize || stored.size === job.fileSize)) {
      return await finishJob(payload, job, key, stored.size)
    }

    const partSize = job.partSize || getPartSize()
    let size = job.fileSize || null

    // Small file, or size unknown: probe with a 1-part range request
    if (!job.uploadId) {
      const firstEnd = partSize - 1
      const res = await download(job.downloadUrl, [0, firstEnd])
      size = totalFrom(res) ?? size
      const isWhole = res.status === 200 || (size !== null && size <= partSize)
      if (isWhole) {
        const copied = await copyWhole(bucket, key, res, size)
        return await finishJob(payload, job, key, copied)
      }
      if (!size) throw new Error('unknown file size')
      // Big file: start a multipart upload; the probe response is part 1
      const upload = await bucket.createMultipartUpload(key, { httpMetadata })
      const part = await upload.uploadPart(1, await sizedBody(res, partSize))
      job = await updateJob(payload, job.id, {
        uploadId: upload.uploadId,
        parts: [{ partNumber: part.partNumber, etag: part.etag }],
        nextPart: 2,
        partSize,
        fileSize: size,
      })
    }

    size = job.fileSize!
    const totalParts = Math.ceil(size / partSize)
    const upload = bucket.resumeMultipartUpload(key, job.uploadId!)
    const parts = [...((job.parts as R2Part[] | null) ?? [])]
    let next = job.nextPart || parts.length + 1
    while (next <= totalParts) {
      if (Date.now() >= deadline) {
        await updateJob(payload, job.id, { lockedUntil: null })
        return {
          jobId,
          recordingId: job.recordingId,
          status: 'partial',
          reason: `${next - 1}/${totalParts} parts`,
        }
      }
      const start = (next - 1) * partSize
      const end = Math.min(start + partSize, size) - 1
      const res = await download(job.downloadUrl, [start, end])
      if (res.status !== 206) {
        await res.body?.cancel().catch(() => {})
        throw new Error('download server ignored the Range header')
      }
      const part = await upload.uploadPart(next, await sizedBody(res, end - start + 1))
      parts.push({ partNumber: part.partNumber, etag: part.etag })
      next++
      job = await updateJob(payload, job.id, { parts, nextPart: next })
    }
    await upload.complete(parts)
    return await finishJob(payload, job, key, size)
  } catch (err) {
    const attempts = (job.attempts ?? 0) + 1
    const failed = attempts >= MAX_ATTEMPTS
    const data: Partial<RecordingImport> = {
      attempts,
      lastError: String(err).slice(0, 500),
      lockedUntil: null,
      status: failed ? 'failed' : 'pending',
    }
    // Expired or missing download link: ask RealtimeKit for a fresh one
    if (err instanceof DownloadError && err.status >= 400 && err.status < 500) {
      if (isRealtimeConfigured()) {
        const rec = await getRecording(job.recordingId).catch((): null => null)
        if (rec?.download_url) data.downloadUrl = rec.download_url
      }
      // A different link may serve a different file layout: start the copy over
      if (job.uploadId && data.downloadUrl && data.downloadUrl !== job.downloadUrl) {
        const bucket = custom(payload).r2
        await bucket
          ?.resumeMultipartUpload(key, job.uploadId)
          .abort()
          .catch(() => {})
        Object.assign(data, { uploadId: null, parts: null, nextPart: 1 })
      }
    }
    await updateJob(payload, job.id, data)
    payload.logger.warn({
      err: String(err),
      recordingId: job.recordingId,
      msg: 'Recording copy failed',
    })
    return {
      jobId,
      recordingId: job.recordingId,
      status: failed ? 'failed' : 'retry',
      reason: String(err),
    }
  }
}
