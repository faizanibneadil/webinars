'use client'

import { useCallback, useEffect, useRef } from 'react'

import { ApiError } from '@/utilities/unwrap'

import { type Phase, REJOIN_DELAYS_MS } from './phases'

/**
 * Connection lost: try to rejoin on our own (3 times, waiting longer each time) before
 * showing "Connection lost". Returns `rejoin`, which schedules the next try, and `reset`,
 * called after any successful join.
 */
export function useAutoRejoin({
  phase,
  setPhase,
  join,
  phaseForError,
}: {
  phase: Phase
  setPhase: (p: Phase) => void
  join: () => Promise<Phase>
  phaseForError: (err: unknown) => Phase
}) {
  const triesRef = useRef(0)

  const rejoin = useCallback(() => {
    const attempt = triesRef.current
    if (attempt >= REJOIN_DELAYS_MS.length) {
      triesRef.current = 0
      return setPhase({ kind: 'out', reason: 'disconnected' })
    }
    triesRef.current = attempt + 1
    setPhase({
      kind: 'rejoining',
      attempt: attempt + 1,
      at: Date.now() + REJOIN_DELAYS_MS[attempt],
    })
  }, [setPhase])

  const reset = useCallback(() => {
    triesRef.current = 0
  }, [])

  const rejoinAt = phase.kind === 'rejoining' ? phase.at : 0
  useEffect(() => {
    if (!rejoinAt) return
    const t = window.setTimeout(
      async () => {
        try {
          const next = await join()
          triesRef.current = 0
          setPhase(next)
        } catch (err) {
          // Out of the class for a reason a retry cannot fix (ended, removed, ...)
          if (err instanceof ApiError && err.status >= 400 && err.status < 500)
            return setPhase(phaseForError(err))
          rejoin()
        }
      },
      Math.max(0, rejoinAt - Date.now()),
    )
    return () => window.clearTimeout(t)
  }, [join, phaseForError, rejoin, rejoinAt, setPhase])

  return { rejoin, reset }
}
