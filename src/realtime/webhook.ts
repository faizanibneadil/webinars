import type { PayloadRequest } from 'payload'

import { canManageWebinar } from '../access/webinars'
import type { Webinar } from '../payload-types'
import { runInBackground } from './background'
import { getActiveRecording, isRealtimeConfigured, startRecording } from './client'
import { processRecordingImports, queueRecordingImport } from './recordings'

// RealtimeKit webhooks: https://developers.cloudflare.com/realtime/realtimekit/webhooks/
// Each request body is signed with RSA-SHA256 (header `rtk-signature`, base64). The public key
// comes from RealtimeKit's well-known URL, or from REALTIMEKIT_WEBHOOK_PUBLIC_KEY when set.

const PUBLIC_KEY_URL = 'https://api.realtime.cloudflare.com/.well-known/webhooks.json'

let cachedKey: { pem: string; key: CryptoKey } | null = null
/** The fetched key PEM is kept for a while, so not every webhook calls the key URL. */
const KEY_TTL_MS = 10 * 60_000
let cachedPem: { pem: string; at: number } | null = null

/** For tests */
export const resetWebhookKeyCache = () => {
  cachedKey = null
  cachedPem = null
}

const pemToDer = (pem: string) => {
  const b64 = pem
    .replace(/\\n/g, '')
    .replace(/-----BEGIN PUBLIC KEY-----/, '')
    .replace(/-----END PUBLIC KEY-----/, '')
    .replace(/\s+/g, '')
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}

const loadPublicKeyPem = async (fresh = false): Promise<string> => {
  if (process.env.REALTIMEKIT_WEBHOOK_PUBLIC_KEY) return process.env.REALTIMEKIT_WEBHOOK_PUBLIC_KEY
  if (!fresh && cachedPem && Date.now() - cachedPem.at < KEY_TTL_MS) return cachedPem.pem
  const res = await fetch(PUBLIC_KEY_URL)
  if (!res.ok) throw new Error(`Could not fetch RealtimeKit webhook key (${res.status})`)
  const json = (await res.json()) as { data?: { publicKey?: string } }
  if (!json.data?.publicKey) throw new Error('RealtimeKit webhook key missing in response')
  cachedPem = { pem: json.data.publicKey, at: Date.now() }
  return json.data.publicKey
}

const getPublicKey = async (fresh = false): Promise<CryptoKey> => {
  const pem = await loadPublicKeyPem(fresh)
  if (cachedKey?.pem === pem) return cachedKey.key
  const key = await crypto.subtle.importKey(
    'spki',
    pemToDer(pem),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  )
  cachedKey = { pem, key }
  return key
}

export const verifyWebhookSignature = async (
  body: ArrayBuffer,
  signature: string | null,
): Promise<boolean> => {
  if (!signature) return false
  let sig: Uint8Array<ArrayBuffer>
  try {
    sig = Uint8Array.from(atob(signature.trim()), (c) => c.charCodeAt(0))
  } catch {
    return false
  }
  const key = await getPublicKey()
  if (await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, body)) return true
  // The cached key may be old (key rotation): check once more with a freshly fetched key
  if (process.env.REALTIMEKIT_WEBHOOK_PUBLIC_KEY || !cachedPem) return false
  if (Date.now() - cachedPem.at < 60_000) return false
  const freshKey = await getPublicKey(true)
  return crypto.subtle.verify('RSASSA-PKCS1-v1_5', freshKey, sig, body)
}

/* ---------------- dedup ---------------- */

export const sha256Hex = async (data: ArrayBuffer | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Records a one-time key (webhook delivery id, or "auto recording for session X").
 * Returns false when the key was already recorded.
 */
export const claimOnce = async (req: PayloadRequest, key: string, event?: string) => {
  try {
    await req.payload.create({
      collection: 'webhook-deliveries',
      data: { key: key.slice(0, 300), event: event ?? null },
      overrideAccess: true,
      depth: 0,
    })
    return true
  } catch (err) {
    const { totalDocs } = await req.payload.count({
      collection: 'webhook-deliveries',
      where: { key: { equals: key.slice(0, 300) } },
      overrideAccess: true,
    })
    if (totalDocs > 0) return false
    throw err
  }
}

export const isClaimed = async (req: PayloadRequest, key: string) =>
  (
    await req.payload.count({
      collection: 'webhook-deliveries',
      where: { key: { equals: key.slice(0, 300) } },
      overrideAccess: true,
    })
  ).totalDocs > 0

export const releaseClaim = (req: PayloadRequest, key: string) =>
  req.payload
    .delete({
      collection: 'webhook-deliveries',
      where: { key: { equals: key.slice(0, 300) } },
      overrideAccess: true,
    })
    .catch((): null => null)

/** Removes dedup rows older than `days` (run by the cron job). Returns how many. */
export const cleanUpDeliveries = async (req: PayloadRequest, days = 7): Promise<number> => {
  const before = new Date(Date.now() - days * 86_400_000).toISOString()
  const d1 = (req.payload.config.custom as { d1?: any } | undefined)?.d1
  if (d1) {
    const res = await d1
      .prepare('DELETE FROM webhook_deliveries WHERE created_at < ?1')
      .bind(before)
      .run()
    return res.meta?.changes ?? 0
  }
  const res = await req.payload.delete({
    collection: 'webhook-deliveries',
    where: { createdAt: { less_than: before } },
    overrideAccess: true,
  })
  return res.docs.length
}

/* ---------------- event handling ---------------- */

type Participant = {
  peerId?: string
  customParticipantId?: string
  clientSpecificId?: string
  joinedAt?: string
  leftAt?: string
}

export type WebhookEvent = {
  event: string
  meeting?: { id?: string; sessionId?: string; startedAt?: string; endedAt?: string }
  participant?: Participant
  recording?: {
    id?: string
    recordingId?: string
    status?: string
    downloadUrl?: string
    fileSize?: string | number
    recordingDuration?: number
    startedTime?: string
    meetingId?: string
  }
  reason?: string
}

const findWebinarByMeeting = async (req: PayloadRequest, meetingId?: string) => {
  if (!meetingId) return null
  const res = await req.payload.find({
    collection: 'webinars',
    where: { meetingId: { equals: meetingId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  return (res.docs[0] as Webinar | undefined) ?? null
}

const participantUserId = (p?: Participant): number | null => {
  const raw = p?.customParticipantId ?? p?.clientSpecificId
  const n = Number(raw)
  return raw && Number.isInteger(n) && n > 0 ? n : null
}

const onParticipantJoined = async (req: PayloadRequest, webinar: Webinar, e: WebhookEvent) => {
  if (!webinar.features?.attendance) return 'attendance off'
  const userId = participantUserId(e.participant)
  if (!userId) return 'not tracked'
  const user = await req.payload
    .findByID({
      collection: 'users',
      id: userId,
      depth: 0,
      overrideAccess: true,
      select: { role: true, teacherStatus: true },
      req,
    })
    .catch((): null => null)
  if (!user) return 'unknown user'
  // Attendance is for students only: host, co-hosts, course staff and admins are not counted
  if (await canManageWebinar(req, webinar.id, user)) return 'not tracked'
  const peerId = e.participant?.peerId
  if (peerId) {
    const dup = await req.payload.count({
      collection: 'attendance',
      where: { peerId: { equals: peerId } },
      overrideAccess: true,
      req,
    })
    if (dup.totalDocs) return 'duplicate'
  }
  await req.payload.create({
    collection: 'attendance',
    data: {
      student: userId,
      webinar: webinar.id,
      joinedAt: e.participant?.joinedAt || new Date().toISOString(),
      peerId: peerId ?? null,
    },
    overrideAccess: true,
    req,
  })
  return 'joined'
}

const onParticipantLeft = async (req: PayloadRequest, webinar: Webinar, e: WebhookEvent) => {
  if (!webinar.features?.attendance) return 'attendance off'
  const userId = participantUserId(e.participant)
  if (!userId) return 'not tracked'
  const peerId = e.participant?.peerId
  const open = await req.payload.find({
    collection: 'attendance',
    where: {
      and: [
        { webinar: { equals: webinar.id } },
        { student: { equals: userId } },
        { leftAt: { exists: false } },
        ...(peerId
          ? [{ or: [{ peerId: { equals: peerId } }, { peerId: { exists: false } }] }]
          : []),
      ],
    },
    sort: '-joinedAt',
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const row = open.docs[0]
  if (!row) return 'no open row'
  await req.payload.update({
    collection: 'attendance',
    id: row.id,
    data: { leftAt: e.participant?.leftAt || new Date().toISOString() },
    overrideAccess: true,
    req,
  })
  return 'left'
}

/**
 * Auto recording starts at most once per meeting session. A repeated or replayed
 * meeting.started (same session) never restarts a recording the teacher stopped.
 */
const onMeetingStarted = async (
  req: PayloadRequest,
  webinar: Webinar,
  e: WebhookEvent,
  bodyHash: string | null,
) => {
  if (!webinar.features?.autoRecording || !webinar.meetingId || !isRealtimeConfigured()) {
    return 'no auto recording'
  }
  // A replayed request has the same body, so its hash works when no session id is sent
  const session = e.meeting?.sessionId || bodyHash
  if (!session) return 'no session id'
  const key = `autorec:${webinar.meetingId}:${session}`
  if (!(await claimOnce(req, key, e.event))) return 'auto recording already handled'
  try {
    if (await getActiveRecording(webinar.meetingId)) return 'already recording'
    await startRecording(webinar.meetingId, `webinar-${webinar.id}`)
  } catch (err) {
    await releaseClaim(req, key) // let RealtimeKit's retry try again
    throw err
  }
  return 'recording started'
}

/** Closes attendance rows still open when the session ends. */
const onMeetingEnded = async (req: PayloadRequest, webinar: Webinar, e: WebhookEvent) => {
  if (!webinar.features?.attendance) return 'attendance off'
  const leftAt = e.meeting?.endedAt || new Date().toISOString()
  await req.payload.update({
    collection: 'attendance',
    where: { and: [{ webinar: { equals: webinar.id } }, { leftAt: { exists: false } }] },
    data: { leftAt },
    overrideAccess: true,
    req,
  })
  return 'closed open attendance'
}

const onRecordingStatus = async (req: PayloadRequest, webinar: Webinar, e: WebhookEvent) => {
  const r = e.recording
  const id = r?.id || r?.recordingId
  if (!r || !id) return 'no recording'
  const result = await queueRecordingImport(req.payload, webinar, {
    id,
    status: r.status as any,
    download_url: r.downloadUrl,
    file_size: r.fileSize,
    recording_duration: r.recordingDuration,
    started_time: r.startedTime,
  })
  if (result.status === 'skipped') return `skipped: ${result.reason}`
  if (result.status === 'exists') return 'exists'
  // The copy runs after the answer (big files continue from the cron job)
  const { jobId } = result
  await runInBackground(req.payload, `recording copy ${id}`, () =>
    processRecordingImports(req.payload, { jobIds: [jobId], deadline: Date.now() + 20_000 }),
  )
  return 'queued'
}

export const handleWebhookEvent = async (
  req: PayloadRequest,
  e: WebhookEvent,
  bodyHash: string | null = null,
): Promise<string> => {
  const webinar =
    (await findWebinarByMeeting(req, e.meeting?.id)) ??
    (await findWebinarByMeeting(req, e.recording?.meetingId))
  if (!webinar) return 'unknown meeting'
  switch (e.event) {
    case 'meeting.participantJoined':
      return onParticipantJoined(req, webinar, e)
    case 'meeting.participantLeft':
      return onParticipantLeft(req, webinar, e)
    case 'meeting.started':
      return onMeetingStarted(req, webinar, e, bodyHash)
    case 'meeting.ended':
      return onMeetingEnded(req, webinar, e)
    case 'recording.statusUpdate':
      return onRecordingStatus(req, webinar, e)
    default:
      return 'ignored'
  }
}
