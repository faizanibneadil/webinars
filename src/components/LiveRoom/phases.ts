import { ApiError } from '@/utilities/unwrap'

import type { Meeting } from './useMeeting'

export type EndReason = 'ended' | 'removed' | 'left' | 'disconnected'

/** Where the visitor is, from the lobby to the screens after the class. */
export type Phase =
  | { kind: 'lobby' }
  | { kind: 'connecting'; label: string }
  | { kind: 'waiting' }
  /** Joined, but in the waiting room until a teacher lets you in */
  | { kind: 'admission'; meeting: Meeting; rejoin: boolean }
  /** A teacher did not let you in */
  | { kind: 'denied' }
  | { kind: 'rejoining'; attempt: number; at: number }
  | { kind: 'room'; meeting: Meeting; notice: string | null }
  | { kind: 'out'; reason: EndReason }
  | { kind: 'blocked'; heading: string; body: string }
  | { kind: 'error'; message: string }

/** Automatic rejoin after the connection drops: tries and the wait before each. */
export const REJOIN_DELAYS_MS = [2_000, 4_000, 8_000]

export const errorText = (err: unknown) =>
  err instanceof Error && err.message ? err.message : 'Something went wrong. Please try again.'

export const cancelledPhase: Phase = {
  kind: 'blocked',
  heading: 'This class was cancelled',
  body: 'Your teacher cancelled this class.',
}

/** The screen to show for a failed join or status call. */
export function phaseForError(err: unknown, presenter: boolean): Phase {
  if (err instanceof ApiError) {
    if (err.code === 'not_started') return { kind: 'waiting' }
    if (err.code === 'ended') return { kind: 'out', reason: 'ended' }
    if (err.code === 'removed')
      return {
        kind: 'blocked',
        heading: 'You were removed from this class',
        body: 'Your teacher removed you from the live room. Talk to your teacher if you think this was a mistake.',
      }
    if (err.code === 'cancelled') return cancelledPhase
    if (err.code === 'draft')
      return {
        kind: 'blocked',
        heading: 'This class is still a draft',
        body: 'Schedule the class from its page first, then start it here.',
      }
    if (err.code === 'realtime_busy')
      return {
        kind: 'error',
        message: 'The live class service is busy right now. Please try again in a minute.',
      }
    if (err.code === 'realtime_not_configured' || err.status === 503)
      return {
        kind: 'blocked',
        heading: 'Live classes are not set up yet',
        body: presenter
          ? 'The video service (Cloudflare RealtimeKit) has no app id or API token yet. Ask the admin to add them.'
          : 'The video service is not ready yet. Please tell your teacher.',
      }
    if (err.status === 403 || err.status === 401)
      return { kind: 'blocked', heading: 'This room is closed to you', body: err.message }
  }
  return { kind: 'error', message: errorText(err) }
}
