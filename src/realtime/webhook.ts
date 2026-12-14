import type { PayloadRequest } from 'payload'

import { relId } from '../access/webinars'
import type { Webinar } from '../payload-types'
import { getActiveRecording, isRealtimeConfigured, startRecording } from './client'
import { importRecording } from './recordings'

// RealtimeKit webhooks: https://developers.cloudflare.com/realtime/realtimekit/webhooks/
// Each request body is signed with RSA-SHA256 (header `rtk-signature`, base64). The public key
// comes from RealtimeKit's well-known URL, or from REALTIMEKIT_WEBHOOK_PUBLIC_KEY when set.

const PUBLIC_KEY_URL = 'https://api.realtime.cloudflare.com/.well-known/webhooks.json'

let cachedKey: { pem: string; key: CryptoKey } | null = null

const pemToDer = (pem: string) => {
  const b64 = pem
    .replace(/\\n/g, '')
    .replace(/-----BEGIN PUBLIC KEY-----/, '')
    .replace(/-----END PUBLIC KEY-----/, '')
    .replace(/\s+/g, '')
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}

const loadPublicKeyPem = async (): Promise<string> => {
  if (process.env.REALTIMEKIT_WEBHOOK_PUBLIC_KEY) return process.env.REALTIMEKIT_WEBHOOK_PUBLIC_KEY
  const res = await fetch(PUBLIC_KEY_URL)
  if (!res.ok) throw new Error(`Could not fetch RealtimeKit webhook key (${res.status})`)
  const json = (await res.json()) as { data?: { publicKey?: string } }
  if (!json.data?.publicKey) throw new Error('RealtimeKit webhook key missing in response')
  return json.data.publicKey
}

const getPublicKey = async (): Promise<CryptoKey> => {
  const pem = await loadPublicKeyPem()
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
  return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, body)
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
  meeting?: { id?: string; startedAt?: string; endedAt?: string }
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

/** Host and co-hosts are not counted as attendees. */
const isWebinarStaff = (webinar: Webinar, userId: number) =>
  relId(webinar.host) === userId ||
  (Array.isArray(webinar.coHosts) && webinar.coHosts.map(relId).includes(userId))

const onParticipantJoined = async (req: PayloadRequest, webinar: Webinar, e: WebhookEvent) => {
  if (!webinar.features?.attendance) return 'attendance off'
  const userId = participantUserId(e.participant)
  if (!userId || isWebinarStaff(webinar, userId)) return 'not tracked'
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
  const user = await req.payload
    .findByID({ collection: 'users', id: userId, depth: 0, overrideAccess: true, select: {}, req })
    .catch((): null => null)
  if (!user) return 'unknown user'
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

const onMeetingStarted = async (req: PayloadRequest, webinar: Webinar) => {
  if (!webinar.features?.autoRecording || !webinar.meetingId || !isRealtimeConfigured()) {
    return 'no auto recording'
  }
  if (await getActiveRecording(webinar.meetingId)) return 'already recording'
  await startRecording(webinar.meetingId, `webinar-${webinar.id}`)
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
  const result = await importRecording(req, webinar, {
    id,
    status: r.status as any,
    download_url: r.downloadUrl,
    file_size: r.fileSize,
    recording_duration: r.recordingDuration,
    started_time: r.startedTime,
  })
  return result.status === 'skipped' ? `skipped: ${result.reason}` : result.status
}

export const handleWebhookEvent = async (req: PayloadRequest, e: WebhookEvent): Promise<string> => {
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
      return onMeetingStarted(req, webinar)
    case 'meeting.ended':
      return onMeetingEnded(req, webinar, e)
    case 'recording.statusUpdate':
      return onRecordingStatus(req, webinar, e)
    default:
      return 'ignored'
  }
}
