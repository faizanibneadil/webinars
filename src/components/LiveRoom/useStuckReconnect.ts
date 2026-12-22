'use client'

import { useEffect, useRef } from 'react'

import { type Meeting, isOutOfRoom } from './useMeeting'

/** One of the SDK's own join tries may wait 20 s for an answer, so give it time for a second. */
const STUCK_MS = 30_000

/**
 * The internet is back but the SDK could not get into the room again: it only logs that and
 * sends no event, so nothing would ever retry. Calls `onStuck` when that lasts.
 */
export function useStuckReconnect(meeting: Meeting | null, onStuck: () => void): void {
  const stuckRef = useRef(onStuck)
  useEffect(() => {
    stuckRef.current = onStuck
  })
  useEffect(() => {
    if (!meeting) return
    const { self, meta } = meeting
    let timer: number | undefined
    const check = () => {
      window.clearTimeout(timer)
      if (isOutOfRoom(meeting) && meta.socketState?.state === 'connected')
        timer = window.setTimeout(() => stuckRef.current(), STUCK_MS)
    }
    check()
    self.on('roomLeft', check)
    self.on('roomJoined', check)
    self.on('waitlisted', check)
    meta.on('socketConnectionUpdate', check)
    return () => {
      window.clearTimeout(timer)
      self.off('roomLeft', check)
      self.off('roomJoined', check)
      self.off('waitlisted', check)
      meta.off('socketConnectionUpdate', check)
    }
  }, [meeting])
}
