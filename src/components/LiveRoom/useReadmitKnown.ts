'use client'

import { useEffect, useRef } from 'react'

import type { ToastFn } from './Room/Toasts'
import { admissionKey, waitingOnce } from './useAdmittedSet'
import { type Meeting, type WaitingPerson, presenterPeerIds } from './useMeeting'

/** A non-lead presenter re-admits a known student only if the lead has not after this long. */
const FALLBACK_ADMIT_MS = 4000

/**
 * Presenters: let students already admitted this session back in without asking (a dropped
 * connection or a reload sends them to the waiting room again), and toast about new ones.
 */
export function useReadmitKnown({
  meeting,
  presenter,
  waiting,
  admitted,
  toast,
}: {
  meeting: Meeting
  presenter: boolean
  waiting: WaitingPerson[]
  admitted: () => Set<string>
  toast: ToastFn
}): void {
  const seenRef = useRef(new Set<string>())
  const tried = useRef(new Map<string, number>())
  // Fallback re-admissions waiting to fire, by peer id. Kept across re-renders: the list
  // changing (another student arriving) must not cancel them, or nobody would retry.
  const fallbacks = useRef(new Map<string, number>())
  useEffect(() => {
    const timers = fallbacks.current
    return () => {
      timers.forEach((t) => window.clearTimeout(t))
      timers.clear()
    }
  }, [])
  useEffect(() => {
    if (!presenter) return
    const set = admitted()
    const selfId = meeting.self.id
    // The lead teacher (lowest peer id) re-admits at once; the others only if it did not
    const lead = [selfId, ...presenterPeerIds(meeting)].sort()[0] === selfId
    const fresh: WaitingPerson[] = []
    const known = (p: WaitingPerson) =>
      admitted().has(admissionKey(p)) || admitted().has(admissionKey({ userId: p.userId }))
    for (const p of waiting) {
      if (set.has(admissionKey(p)) || set.has(admissionKey({ userId: p.userId }))) {
        if (tried.current.has(p.peerId)) continue
        tried.current.set(p.peerId, Date.now())
        const go = () => {
          fallbacks.current.delete(p.peerId)
          try {
            if (!meeting.participants.waitlisted.get(p.peerId)) return
            // Denied or removed by another teacher in the meantime
            if (!known(p)) return
            meeting.participants.acceptWaitingRoomRequest(p.peerId)
          } catch {
            /* not joined any more */
          }
        }
        if (lead) go()
        else fallbacks.current.set(p.peerId, window.setTimeout(go, FALLBACK_ADMIT_MS))
        continue
      }
      if (!seenRef.current.has(p.peerId)) fresh.push(p)
    }
    seenRef.current = new Set(waiting.map((p) => p.peerId))
    for (const id of tried.current.keys()) if (!seenRef.current.has(id)) tried.current.delete(id)
    for (const [id, t] of fallbacks.current) {
      if (seenRef.current.has(id)) continue
      window.clearTimeout(t)
      fallbacks.current.delete(id)
    }
    const arrived = waitingOnce(fresh)
    if (arrived.length === 1)
      toast(`${arrived[0].name} is waiting to join. Open People to let them in.`)
    else if (arrived.length > 1)
      toast(`${arrived.length} students are waiting to join. Open People to let them in.`)
  }, [admitted, meeting, presenter, toast, waiting])
}
