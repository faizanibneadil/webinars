'use client'

import { useEffect, useRef } from 'react'

import { isWaitlisted } from './joinFlow'
import type { Phase } from './phases'
import type { Meeting } from './useMeeting'

/**
 * A student in the waiting room: the SDK joins them by itself once a teacher says yes, or
 * leaves on a no. A "no" is final for this attempt: no automatic retry (they can ask again).
 */
export function useAdmissionWatch({
  meeting,
  rejoin,
  mock,
  setPhase,
  onGone,
  onDisconnect,
}: {
  /** The meeting while waiting to be let in, else null */
  meeting: Meeting | null
  /** Waiting again after an automatic rejoin */
  rejoin: boolean
  mock: boolean
  setPhase: (p: Phase) => void
  /** The meeting is over for this tab: close its connection */
  onGone: () => void
  onDisconnect: () => void
}) {
  const goneRef = useRef(onGone)
  const disconnectRef = useRef(onDisconnect)
  useEffect(() => {
    goneRef.current = onGone
    disconnectRef.current = onDisconnect
  })

  useEffect(() => {
    const m = meeting
    if (!m) return
    const self = m.self as unknown as {
      on: (e: string, fn: (...a: never[]) => void) => unknown
      off: (e: string, fn: (...a: never[]) => void) => unknown
    }
    const toRoom = () =>
      setPhase({
        kind: 'room',
        meeting: m,
        notice: rejoin ? 'Reconnected.' : 'Your teacher let you in.',
      })
    const onJoined = () => toRoom()
    const stop = () => {
      self.off('roomJoined', onJoined)
      self.off('roomLeft', onLeft)
    }
    const onLeft = ({ state }: { state: string }) => {
      // The SDK reconnects by itself and waits again
      if (state === 'disconnected') return
      stop()
      goneRef.current()
      if (state === 'rejected') return setPhase({ kind: 'denied' })
      if (state === 'ended') return setPhase({ kind: 'out', reason: 'ended' })
      if (state === 'kicked') return setPhase({ kind: 'out', reason: 'removed' })
      if (state === 'failed') return disconnectRef.current()
      setPhase({ kind: 'out', reason: 'left' })
    }
    self.on('roomJoined', onJoined)
    self.on('roomLeft', onLeft)
    // Let in between join() and now
    if (m.self.roomJoined && !isWaitlisted(m)) toRoom()
    if (mock) (window as unknown as { __mockAdmission?: unknown }).__mockAdmission = m
    return stop
  }, [meeting, rejoin, mock, setPhase])
}
