'use client'

import { useCallback, useMemo, useRef } from 'react'

import type { Meeting, WaitingPerson } from './useMeeting'

/** Who a waiting student is, across rejoins: our app user id, else the RealtimeKit one. */
export const admissionKey = (p: { appUserId?: string | number | null; userId: string }) =>
  p.appUserId ? `app:${p.appUserId}` : `rtk:${p.userId}`

/** Each waiting student once: one with two devices waits twice, and Admit or Deny acts on both. */
export const waitingOnce = (list: WaitingPerson[]): WaitingPerson[] => [
  ...new Map(list.map((p) => [admissionKey(p), p])).values(),
]

const storageKey = (roomId: number, session: string) => `live-admitted:${roomId}:${session}`

/** This live session of the meeting: a new start of the class begins a new admitted list. */
const sessionOf = (m: Meeting) => {
  const meta = m.meta as unknown as {
    sessionId?: string
    meetingStartedTimestamp?: Date | string
  }
  if (meta?.sessionId) return String(meta.sessionId)
  const t = meta?.meetingStartedTimestamp ? new Date(meta.meetingStartedTimestamp).getTime() : 0
  return t ? String(t) : 'current'
}

/** A JSON list of strings (from storage or a broadcast), or nothing. */
export const readList = (v: unknown): string[] => {
  if (typeof v !== 'string') return []
  try {
    const list = JSON.parse(v) as unknown
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

/**
 * The students a teacher let in during this live session (by admissionKey), kept in this tab's
 * sessionStorage so a reload remembers them.
 */
export function useAdmittedSet(meeting: Meeting, roomId: number) {
  const session = useMemo(() => sessionOf(meeting), [meeting])
  const admittedRef = useRef<Set<string> | null>(null)

  // Restored from storage on first use
  const admitted = useCallback((): Set<string> => {
    if (admittedRef.current) return admittedRef.current
    let set = new Set<string>()
    try {
      const raw = window.sessionStorage.getItem(storageKey(roomId, session))
      set = new Set(readList(raw))
      // Older sessions of this class are no use any more
      for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
        const k = window.sessionStorage.key(i)
        if (k?.startsWith(`live-admitted:${roomId}:`) && k !== storageKey(roomId, session))
          window.sessionStorage.removeItem(k)
      }
    } catch {
      /* storage blocked */
    }
    admittedRef.current = set
    return set
  }, [roomId, session])

  const save = useCallback(() => {
    try {
      window.sessionStorage.setItem(
        storageKey(roomId, session),
        JSON.stringify([...admitted()].slice(-2000)),
      )
    } catch {
      /* storage full or blocked */
    }
  }, [admitted, roomId, session])

  const remember = useCallback(
    (keys: string[]) => {
      const set = admitted()
      keys.forEach((k) => set.add(k))
      save()
    },
    [admitted, save],
  )
  const forgetKeys = useCallback(
    (keys: string[]) => {
      const set = admitted()
      keys.forEach((k) => set.delete(k))
      save()
    },
    [admitted, save],
  )

  return { admitted, remember, forgetKeys }
}
