'use client'

import { useEffect, useRef } from 'react'

import { ApiError } from '@/utilities/unwrap'

import { getLiveStatus } from './joinFlow'
import { cancelledPhase, type Phase } from './phases'

type LiveActions = Parameters<typeof getLiveStatus>[0]

/** Waiting room: ask the cheap status endpoint every 10-15 s (jittered). */
const WAIT_POLL_MS = 10_000
const WAIT_JITTER_MS = 5_000

/**
 * Before the class starts: poll the status endpoint (only while the tab is visible) and join
 * once the class is live. No /join calls while waiting, so a full class of waiting students
 * costs the server almost nothing.
 */
export function useWaitingPoll({
  active,
  liveActions,
  roomId,
  mock,
  onLive,
  setPhase,
  phaseForError,
}: {
  active: boolean
  liveActions: LiveActions
  roomId: number
  mock: boolean
  onLive: () => void
  setPhase: (p: Phase) => void
  phaseForError: (err: unknown) => Phase
}) {
  // Latest callbacks, so a new render does not restart the timer
  const onLiveRef = useRef(onLive)
  const toPhaseRef = useRef(phaseForError)
  useEffect(() => {
    onLiveRef.current = onLive
    toPhaseRef.current = phaseForError
  })

  useEffect(() => {
    if (!active) return
    let timer = 0
    let stopped = false
    const poll = async (): Promise<void> => {
      window.clearTimeout(timer)
      if (stopped) return
      if (document.visibilityState === 'visible') {
        try {
          const s = await getLiveStatus(liveActions, roomId)
          if (stopped) return
          // The mock has no RealtimeKit (canJoin is false): the status alone decides
          if (s.status === 'live' && (s.canJoin || mock)) {
            stopped = true
            return onLiveRef.current()
          }
          if (s.status === 'ended') return setPhase({ kind: 'out', reason: 'ended' })
          if (s.status === 'cancelled') return setPhase(cancelledPhase)
        } catch (err) {
          if (err instanceof ApiError && (err.status === 401 || err.status === 403))
            return setPhase(toPhaseRef.current(err))
          // A new version was deployed while waiting: this page's actions are gone, load it again
          if (err instanceof ApiError && err.code === 'stale_app') return window.location.reload()
          /* network blip: try again later */
        }
      }
      if (!stopped) timer = window.setTimeout(poll, WAIT_POLL_MS + Math.random() * WAIT_JITTER_MS)
    }
    timer = window.setTimeout(poll, WAIT_POLL_MS + Math.random() * WAIT_JITTER_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void poll()
    }
    document.addEventListener('visibilitychange', onVisible)
    if (mock)
      (window as unknown as { __mockWaiting?: unknown }).__mockWaiting = { poll: () => poll() }
    return () => {
      stopped = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [active, liveActions, mock, roomId, setPhase])
}
