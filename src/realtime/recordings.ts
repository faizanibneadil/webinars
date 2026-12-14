import type { Payload } from 'payload'

import { relId } from '../access/webinars'
import type { RecordingImport, Webinar } from '../payload-types'
import { getRecording, isRealtimeConfigured, type RtkRecording } from './client'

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

type R2Part = { partNumber: number; etag: string }
type R2Upload = {
  uploadId: string
  uploadPart: (partNumber: number, value: any) => Promise<R2Part>
  complete: (parts: R2Part[]) => Promise<unknown>
  abort: () => Promise<void>
}
type R2Like = {
  put: (key: string, value: any, options?: any) => Promise<unknown>
  head: (key: string) => Promise<{ size: number } | null>
  createMultipartUpload: (key: string, options?: any) => Promise<R2Upload>
  resumeMultipartUpload: (key: string, uploadId: string) => R2Upload
}
type D1Like = {
  prepare: (sql: string) => {
    bind: (...values: unknown[]) => { run: () => Promise<{ meta?: { changes?: number } }> }
  }
}

const custom = (payload: Payload) => (payload.config.custom ?? {}) as { r2?: R2Like; d1?: D1Like }

const MiB = 1024 * 1024
/** R2 needs parts of at least 5 MiB (except the last). */
const MIN_PART = 5 * MiB
const DEFAULT_PART = 32 * MiB
/** After this many failed runs a job is marked failed (sync starts it again). */
export const MAX_ATTEMPTS = 8
const httpMetadata = { contentType: 'video/mp4' }

export const getPartSize = () => {
  const fromEnv = Number(process.env.RECORDING_PART_SIZE)
  return Number.isFinite(fromEnv) && fromEnv >= MIN_PART ? Math.floor(fromEnv) : DEFAULT_PART
}

export const recordingFilename = (webinarId: number, recordingId: string) =>
  `recording-${webinarId}-${recordingId.replace(/[^a-zA-Z0-9-]/g, '')}.mp4`

export const findImportedRecording = async (payload: Payload, recordingId: string) => {
  const res = await payload.find({
    collection: 'media',
    where: { recordingId: { equals: recordingId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return res.docs[0] ?? null
}

const findJob = async (payload: Payload, recordingId: string) => {
  const res = await payload.find({
    collection: 'recording-imports',
    where: { recordingId: { equals: recordingId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return (res.docs[0] as RecordingImport | undefined) ?? null
}

const updateJob = (payload: Payload, id: number, data: Partial<RecordingImport>) =>
  payload.update({
    collection: 'recording-imports',
    id,
    data: data as any,
    depth: 0,
    overrideAccess: true,
  }) as Promise<RecordingImport>

/* ---------------- queue ---------------- */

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

/* ---------------- run ---------------- */

/** Takes the job for this run. False when another run holds it or it is not pending. */
const claimJob = async (payload: Payload, jobId: number, leaseMs: number): Promise<boolean> => {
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

class DownloadError extends Error {
  status: number
  constructor(status: number) {
    super(`Recording download failed (${status})`)
    this.status = status
  }
}

const download = async (url: string, range?: [number, number]) => {
  const res = await fetch(url, range ? { headers: { Range: `bytes=${range[0]}-${range[1]}` } } : {})
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => {})
    throw new DownloadError(res.status)
  }
  return res
}

/** A stream with a known length (Workers need it to upload a stream to R2). */
const sizedBody = async (res: Response, length: number): Promise<any> => {
  const FLS = (globalThis as any).FixedLengthStream
  if (FLS && length > 0) {
    const { readable, writable } = new FLS(length)
    void res.body!.pipeTo(writable).catch(() => {})
    return readable
  }
  return res.arrayBuffer()
}

/** Total size from `Content-Range: bytes 0-0/12345`, or from Content-Length. */
const totalFrom = (res: Response): number | null => {
  const range = res.headers.get('content-range')
  const total = range?.match(/\/(\d+)\s*$/)?.[1]
  if (total) return Number(total)
  const len = Number(res.headers.get('content-length'))
  return res.status === 200 && len > 0 ? len : null
}

/** Copies the whole file in one request (small files, or the server ignores Range). */
const copyWhole = async (bucket: R2Like, key: string, res: Response, size: number | null) => {
  const length = Number(res.headers.get('content-length')) || size || 0
  const body = await sizedBody(res, length)
  await bucket.put(key, body, { httpMetadata })
  const stored = await bucket.head(key)
  return stored?.size ?? length
}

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
