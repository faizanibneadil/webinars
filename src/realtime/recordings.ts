import type { PayloadRequest } from 'payload'

import { relId } from '../access/webinars'
import type { Webinar } from '../payload-types'
import type { RtkRecording } from './client'

// Class recordings: RealtimeKit records into its own bucket and gives a download URL (valid 7
// days). We copy the file into the app's R2 bucket ("webinars" in production) and create a
// `media` entry linked to the webinar. It stays hidden from students (showToStudents=false)
// until the teacher allows it. Importing is idempotent (keyed by the RealtimeKit recording id).

type R2Like = {
  put: (key: string, value: any, options?: any) => Promise<unknown>
  head: (key: string) => Promise<{ size: number } | null>
}

const getBucket = (req: PayloadRequest): R2Like | null =>
  ((req.payload.config.custom as { r2?: R2Like } | undefined)?.r2 as R2Like) ?? null

export const recordingFilename = (webinarId: number, recordingId: string) =>
  `recording-${webinarId}-${recordingId.replace(/[^a-zA-Z0-9-]/g, '')}.mp4`

export const findImportedRecording = async (req: PayloadRequest, recordingId: string) => {
  const res = await req.payload.find({
    collection: 'media',
    where: { recordingId: { equals: recordingId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  return res.docs[0] ?? null
}

/** Streams the file from RealtimeKit into R2. Returns the stored size in bytes. */
const copyToBucket = async (
  bucket: R2Like,
  key: string,
  url: string,
  expectedSize?: number,
): Promise<number> => {
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`Recording download failed (${res.status})`)
  const length = Number(res.headers.get('content-length')) || expectedSize || 0
  const FLS = (globalThis as any).FixedLengthStream
  if (FLS && length > 0) {
    // Workers: stream without holding the whole file in memory
    const { readable, writable } = new FLS(length)
    await Promise.all([
      res.body.pipeTo(writable),
      bucket.put(key, readable, { httpMetadata: { contentType: 'video/mp4' } }),
    ])
    return length
  }
  const buf = await res.arrayBuffer()
  await bucket.put(key, buf, { httpMetadata: { contentType: 'video/mp4' } })
  return buf.byteLength
}

export type ImportResult =
  | { status: 'imported' | 'exists'; mediaId: number }
  | { status: 'skipped'; reason: string }

/**
 * Copies one UPLOADED RealtimeKit recording into R2 and creates its media entry.
 * The owner is the webinar host, so the teacher can manage it.
 */
export const importRecording = async (
  req: PayloadRequest,
  webinar: Pick<Webinar, 'id' | 'title' | 'host'>,
  recording: Pick<
    RtkRecording,
    'id' | 'status' | 'download_url' | 'file_size' | 'recording_duration' | 'started_time'
  >,
): Promise<ImportResult> => {
  if (recording.status !== 'UPLOADED')
    return { status: 'skipped', reason: `status ${recording.status}` }
  if (!recording.download_url) return { status: 'skipped', reason: 'no download url' }

  const existing = await findImportedRecording(req, recording.id)
  if (existing) return { status: 'exists', mediaId: existing.id }

  const bucket = getBucket(req)
  if (!bucket) return { status: 'skipped', reason: 'no R2 bucket binding' }

  const filename = recordingFilename(webinar.id, recording.id)
  const already = await bucket.head(filename).catch((): null => null)
  const size = already?.size
    ? already.size
    : await copyToBucket(
        bucket,
        filename,
        recording.download_url,
        Number(recording.file_size) || undefined,
      )

  // Re-check: a webhook retry may have finished while we were copying
  const raced = await findImportedRecording(req, recording.id)
  if (raced) return { status: 'exists', mediaId: raced.id }

  const started = recording.started_time ? new Date(recording.started_time) : new Date()
  const now = new Date().toISOString()
  // db.create: the file is already in R2, so skip Payload's upload pipeline
  const doc = await req.payload.db.create({
    collection: 'media',
    data: {
      alt: `Recording: ${webinar.title} (${started.toISOString().slice(0, 16).replace('T', ' ')} UTC)`,
      filename,
      mimeType: 'video/mp4',
      filesize: size,
      owner: relId(webinar.host),
      webinar: webinar.id,
      showToStudents: false,
      isPublic: false,
      recordingId: recording.id,
      recordingDuration: recording.recording_duration ?? null,
      createdAt: now,
      updatedAt: now,
    },
    req,
  })
  return { status: 'imported', mediaId: Number(doc.id) }
}
