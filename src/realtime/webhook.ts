import type { PayloadRequest } from 'payload'

import { canManageWebinar } from '@/utilities/canManageWebinar'
import type { Webinar } from '../payload-types'
import { runInBackground } from './background'
import { getActiveRecording, isRealtimeConfigured, startRecording } from './client'
import { PRESENTER_PRESET } from './presets'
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

/* ---------------- participant events (attendance) ---------------- */

export const isParticipantEvent = (e: WebhookEvent) =>
  e.event === 'meeting.participantJoined' || e.event === 'meeting.participantLeft'

const isPresenterPreset = (name: string) => name.startsWith(PRESENTER_PRESET)

type D1Stmt = {
  bind: (...args: unknown[]) => D1Stmt
  first: <T = Record<string, unknown>>() => Promise<T | null>
  run: () => Promise<{ meta?: { changes?: number } }>
}
type D1Like = { prepare: (sql: string) => D1Stmt }
const d1Of = (req: PayloadRequest) =>
  (req.payload.config.custom as { d1?: D1Like } | undefined)?.d1 ?? null

/**
 * Attendance (join records) for join/leave webhooks, written for every class, kept cheap
 * because a class start brings one join per student (and reconnects bring more):
 *   joined: 1 read (webinar + the user's stored preset) + 1 insert
 *           (ON CONFLICT(peer_id) DO NOTHING makes repeats free) = 2 queries
 *   left:   1 read + 1 update = 2 queries
 * Staff are recognised by their stored RealtimeKit preset (realtime-participants). Only when
 * no preset is stored (e.g. tokens issued before this table existed) the access rules run.
 * Without the raw D1 binding (scripts) the same logic runs through Payload.
 */
export const handleParticipantEvent = async (
  req: PayloadRequest,
  e: WebhookEvent,
): Promise<string> => {
  const meetingId = e.meeting?.id
  if (!meetingId) return 'unknown meeting'
  const userId = participantUserId(e.participant)
  const d1 = d1Of(req)

  let webinarId: number
  let preset: string | null = null
  if (d1) {
    const row = await d1
      .prepare(
        `SELECT w.id AS id, p.preset AS preset
         FROM webinars w
         LEFT JOIN realtime_participants p ON p.key = (w.id || ':' || ?2)
         WHERE w.meeting_id = ?1 LIMIT 1`,
      )
      .bind(meetingId, String(userId ?? 0))
      .first<{ id: number; preset: string | null }>()
    if (!row) return 'unknown meeting'
    webinarId = Number(row.id)
    preset = row.preset ?? null
  } else {
    const webinar = await findWebinarByMeeting(req, meetingId)
    if (!webinar) return 'unknown meeting'
    webinarId = webinar.id
  }
  // Joins are recorded even when the class does not show attendance (features.attendance
  // off): they decide who may watch the recordings of classes open to everyone. The toggle
  // only hides attendance (Attendance read access, teacher and student pages).
  if (!userId) return 'not tracked'

  if (e.event === 'meeting.participantJoined') {
    if (!d1 && userId) {
      const stored = await req.payload.find({
        collection: 'realtime-participants',
        where: { key: { equals: `${webinarId}:${userId}` } },
        limit: 1,
        depth: 0,
        pagination: false,
        overrideAccess: true,
        select: { preset: true },
        req,
      })
      preset = stored.docs[0]?.preset ?? null
    }
    if (preset) {
      // Attendance is for students only: presenters (host, co-hosts, course staff, admins)
      if (isPresenterPreset(preset)) return 'not tracked'
    } else {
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
      if (await canManageWebinar(req, webinarId, user)) return 'not tracked'
    }
    return insertAttendance(req, d1, {
      userId,
      webinarId,
      joinedAt: e.participant?.joinedAt || new Date().toISOString(),
      peerId: e.participant?.peerId || null,
    })
  }

  return closeAttendance(req, d1, {
    userId,
    webinarId,
    leftAt: e.participant?.leftAt || new Date().toISOString(),
    peerId: e.participant?.peerId || null,
  })
}

/** A row with this peer id exists (DB constraint, or Payload's own unique check) */
const isUniqueViolation = (err: unknown) =>
  /unique|constraint/i.test(String(err)) ||
  ((err as { name?: string })?.name === 'ValidationError' && /peerId/.test(String(err)))

const insertAttendance = async (
  req: PayloadRequest,
  d1: D1Like | null,
  a: { userId: number; webinarId: number; joinedAt: string; peerId: string | null },
): Promise<string> => {
  const now = new Date().toISOString()
  if (d1) {
    const res = await d1
      .prepare(
        `INSERT INTO attendance (student_id, webinar_id, joined_at, peer_id, updated_at, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?5) ON CONFLICT(peer_id) DO NOTHING`,
      )
      .bind(a.userId, a.webinarId, a.joinedAt, a.peerId, now)
      .run()
    return (res.meta?.changes ?? 1) > 0 ? 'joined' : 'duplicate'
  }
  try {
    await req.payload.create({
      collection: 'attendance',
      data: { student: a.userId, webinar: a.webinarId, joinedAt: a.joinedAt, peerId: a.peerId },
      overrideAccess: true,
      depth: 0,
      select: { peerId: true },
      req,
    })
    return 'joined'
  } catch (err) {
    if (a.peerId && isUniqueViolation(err)) return 'duplicate'
    throw err
  }
}

const closeAttendance = async (
  req: PayloadRequest,
  d1: D1Like | null,
  a: { userId: number; webinarId: number; leftAt: string; peerId: string | null },
): Promise<string> => {
  if (d1) {
    // The newest open row of this connection (or an old row without a peer id)
    const res = await d1
      .prepare(
        `UPDATE attendance SET left_at = ?1, updated_at = ?2
         WHERE id = (
           SELECT id FROM attendance
           WHERE webinar_id = ?3 AND student_id = ?4 AND left_at IS NULL
             AND (?5 IS NULL OR peer_id = ?5 OR peer_id IS NULL)
           ORDER BY joined_at DESC LIMIT 1
         )`,
      )
      .bind(a.leftAt, new Date().toISOString(), a.webinarId, a.userId, a.peerId)
      .run()
    return (res.meta?.changes ?? 0) > 0 ? 'left' : 'no open row'
  }
  const open = await req.payload.find({
    collection: 'attendance',
    where: {
      and: [
        { webinar: { equals: a.webinarId } },
        { student: { equals: a.userId } },
        { leftAt: { exists: false } },
        ...(a.peerId
          ? [{ or: [{ peerId: { equals: a.peerId } }, { peerId: { exists: false } }] }]
          : []),
      ],
    },
    sort: '-joinedAt',
    limit: 1,
    depth: 0,
    pagination: false,
    overrideAccess: true,
    select: { peerId: true },
    req,
  })
  const row = open.docs[0]
  if (!row) return 'no open row'
  await req.payload.update({
    collection: 'attendance',
    id: row.id,
    data: { leftAt: a.leftAt },
    overrideAccess: true,
    depth: 0,
    select: { peerId: true },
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
  // Join records exist for every class (attendance shown or not), so always close them
  const leftAt = e.meeting?.endedAt || new Date().toISOString()
  const d1 = d1Of(req)
  if (d1) {
    // One statement instead of a read + write per open row
    await d1
      .prepare(
        'UPDATE attendance SET left_at = ?1, updated_at = ?2 WHERE webinar_id = ?3 AND left_at IS NULL',
      )
      .bind(leftAt, new Date().toISOString(), webinar.id)
      .run()
    return 'closed open attendance'
  }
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
  if (isParticipantEvent(e)) return handleParticipantEvent(req, e)
  const webinar =
    (await findWebinarByMeeting(req, e.meeting?.id)) ??
    (await findWebinarByMeeting(req, e.recording?.meetingId))
  if (!webinar) return 'unknown meeting'
  switch (e.event) {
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
