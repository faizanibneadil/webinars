import type { PayloadRequest } from 'payload'

import type { RealtimeParticipant } from '@/payload-types'
import { RealtimeError } from '@/lib/realtimekit/api/errors'
import { addParticipant, refreshParticipant } from '@/lib/realtimekit/api/participants'

// Participant token reuse (one row per class + user in `realtime-participants`).
//
//   same meeting + same preset + token valid long enough -> stored token, 0 RealtimeKit calls
//   same meeting, token cleared/expiring or preset changed -> refresh (PATCH preset + new token)
//   no row, other meeting, or participant gone in RealtimeKit -> add participant
//
// Rows are keyed by the logged-in user's id, so a token never goes to another user.
// Invalidation: removed student -> row deleted (the participant is deleted in RealtimeKit);
// class end / restart -> tokens cleared; preset or meeting change -> detected here.

const COLLECTION = 'realtime-participants'
const HOUR = 3600_000

export const participantKey = (webinarId: number | string, userId: number | string) =>
  `${webinarId}:${userId}`

type D1Like = {
  prepare: (sql: string) => { bind: (...args: unknown[]) => { run: () => Promise<unknown> } }
}
const d1Of = (req: PayloadRequest) =>
  (req.payload.config.custom as { d1?: D1Like } | undefined)?.d1 ?? null

export type ParticipantToken = {
  token: string
  participantId: string
  expiresOn: Date
  /** true when no RealtimeKit call was made */
  reused: boolean
}

// Joins for the same class + user that are already running in this isolate (double click,
// two tabs at once): they share one result instead of creating two participants
const inFlight = new Map<string, Promise<ParticipantToken>>()

export const getParticipantToken = (
  req: PayloadRequest,
  input: Parameters<typeof loadParticipantToken>[1],
): Promise<ParticipantToken> => {
  const key = `${participantKey(input.webinarId, input.userId)}:${input.meetingId}:${input.preset}`
  const running = inFlight.get(key)
  if (running) return running
  const p = loadParticipantToken(req, input).finally(() => inFlight.delete(key))
  inFlight.set(key, p)
  return p
}

const loadParticipantToken = async (
  req: PayloadRequest,
  input: {
    webinarId: number
    meetingId: string
    userId: number
    /** The user's createdAt (see the collection) */
    userStamp?: string | null
    name: string
    preset: string
    /** End of the class (ms): a token must outlive it */
    classEnd: number
  },
): Promise<ParticipantToken> => {
  const now = Date.now()
  const key = participantKey(input.webinarId, input.userId)
  const row = (
    await req.payload.find({
      collection: COLLECTION,
      where: { key: { equals: key } },
      limit: 1,
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
    })
  ).docs[0] as RealtimeParticipant | undefined

  const sameMeeting = Boolean(
    row &&
    row.meetingId === input.meetingId &&
    row.participantId &&
    (row.userStamp ?? null) === (input.userStamp ?? null),
  )
  const storedExpiry = row?.expiresOn ? new Date(row.expiresOn).getTime() : 0
  // Reuse only when the token lasts the rest of the class (and at least another hour)
  const minValid = Math.max(now + HOUR, input.classEnd + 30 * 60_000)
  if (
    row &&
    sameMeeting &&
    row.preset === input.preset &&
    row.token &&
    row.userId === input.userId &&
    (row.userStamp ?? null) === (input.userStamp ?? null) &&
    storedExpiry >= minValid
  ) {
    return {
      token: row.token,
      participantId: row.participantId,
      expiresOn: new Date(storedExpiry),
      reused: true,
    }
  }

  const expiresOn = new Date(Math.max(input.classEnd + 2 * HOUR, now + 3 * HOUR))
  let fresh: { participantId: string; token: string } | null = null
  if (row && sameMeeting) {
    try {
      fresh = await refreshParticipant(input.meetingId, row.participantId, {
        preset: row.preset !== input.preset ? input.preset : undefined,
        name: input.name,
        expiresOn,
      })
    } catch (err) {
      // Participant deleted in RealtimeKit (or unknown): add them again below
      if (!(err instanceof RealtimeError) || err.status !== 404) throw err
    }
  }
  if (!fresh) {
    fresh = await addParticipant(input.meetingId, {
      userId: String(input.userId),
      name: input.name,
      preset: input.preset,
      expiresOn,
    })
  }

  const data = {
    key,
    webinarId: input.webinarId,
    userId: input.userId,
    userStamp: input.userStamp ?? null,
    meetingId: input.meetingId,
    participantId: fresh.participantId,
    preset: input.preset,
    token: fresh.token,
    expiresOn: expiresOn.toISOString(),
  }
  await storeRow(req, row?.id ?? null, data).catch((err: unknown) =>
    // Not fatal: the token works, it just won't be reused
    req.payload.logger.warn({ err: String(err), msg: 'Could not store participant token' }),
  )
  return { ...fresh, expiresOn, reused: false }
}

const storeRow = async (
  req: PayloadRequest,
  id: number | null,
  data: Omit<RealtimeParticipant, 'id' | 'createdAt' | 'updatedAt'>,
) => {
  const opts = { overrideAccess: true, depth: 0 as const, select: { key: true as const }, req }
  if (id) {
    await req.payload.update({ collection: COLLECTION, id, data, ...opts })
    return
  }
  try {
    await req.payload.create({ collection: COLLECTION, data, ...opts })
  } catch {
    // Another request (second tab) created the row first: overwrite it
    await req.payload.update({
      collection: COLLECTION,
      where: { key: { equals: data.key } },
      data,
      ...opts,
    })
  }
}

/** Forgets a user's participant in a class (they were removed; RealtimeKit deleted it). */
export const forgetParticipant = (req: PayloadRequest, webinarId: number, userId: number) =>
  req.payload.delete({
    collection: COLLECTION,
    where: { key: { equals: participantKey(webinarId, userId) } },
    overrideAccess: true,
    depth: 0,
    select: { key: true },
    req,
  })

/**
 * Clears every stored token of a class (class ended or restarted). Participant ids are kept,
 * so the next join refreshes the token (1 call) instead of adding the participant again.
 */
export const clearClassTokens = async (req: PayloadRequest, webinarId: number) => {
  const d1 = d1Of(req)
  if (d1) {
    // One statement, whatever the class size
    await d1
      .prepare(
        'UPDATE realtime_participants SET token = NULL, expires_on = NULL WHERE webinar_id = ?1',
      )
      .bind(webinarId)
      .run()
    return
  }
  await req.payload.update({
    collection: COLLECTION,
    where: { webinarId: { equals: webinarId } },
    data: { token: null, expiresOn: null },
    overrideAccess: true,
    depth: 0,
    select: { key: true },
    req,
  })
}
