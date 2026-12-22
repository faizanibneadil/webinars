'use client'

import type { Phase } from './phases'
import { type Meeting, useMeetingEvent } from './useMeeting'

/**
 * After the SDK reconnects by itself, RealtimeKit may put a student back in the waiting room.
 * Show that screen: a teacher's client lets a known student in again on its own.
 */
export function useWaitAgain({
  meeting,
  setPhase,
}: {
  /** The meeting while in the room, else null */
  meeting: Meeting | null
  setPhase: (p: Phase) => void
}): void {
  useMeetingEvent(meeting?.self ?? null, 'waitlisted', () => {
    if (meeting) setPhase({ kind: 'admission', meeting, rejoin: true })
  })
}
