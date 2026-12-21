import type { PayloadRequest } from 'payload'

import type { Participant, WebhookEvent } from './types'
import { PRESENTER_PRESET } from '@/lib/realtimekit/presets'
import { findWebinarByMeeting } from './findWebinarByMeeting'
import { canManageWebinar } from '@/utilities/canManageWebinar'

const participantUserId = (p?: Participant): number | null => {
  const raw = p?.customParticipantId ?? p?.clientSpecificId
  const n = Number(raw)
  return raw && Number.isInteger(n) && n > 0 ? n : null
}

export const isParticipantEvent = (e: WebhookEvent) =>
  e.event === 'meeting.participantJoined' || e.event === 'meeting.participantLeft'

const isPresenterPreset = (name: string) => name.startsWith(PRESENTER_PRESET)

type D1Stmt = {
  bind: (...args: unknown[]) => D1Stmt
  first: <T = Record<string, unknown>>() => Promise<T | null>
  run: () => Promise<{ meta?: { changes?: number } }>
}

type D1Like = { prepare: (sql: string) => D1Stmt }

export const d1Of = (req: PayloadRequest) =>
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
