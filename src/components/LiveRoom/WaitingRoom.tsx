'use client'

// The class waiting room, teacher side.
//
// Students join with a preset that sends them to RealtimeKit's waiting room; a presenter lets
// them in (Admit / Admit all) or turns them away (Deny). Presenters remember whom they admitted
// during this live session (kept in step between teachers with broadcasts and in
// sessionStorage), so a student who drops and rejoins, or reloads the page, is let back in by
// the teachers' clients without asking again. Denied or removed students are forgotten, so they
// wait (or stay out) next time.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { initials } from './people'
import { errorText } from './roomUtils'
import type { ToastFn } from './Toasts'
import { MSG_ADMIT_STATE, MSG_ADMIT_SYNC, isPresenterPreset } from './types'
import {
  type Meeting,
  type WaitingPerson,
  presenterPeerIds,
  useMeetingEvent,
  useWaitlisted,
} from './useMeeting'
import { PRESENTERS } from './useStageAllowance'

/** Who a waiting student is, across rejoins: our app user id, else the RealtimeKit one. */
export const admissionKey = (p: { appUserId?: string | number | null; userId: string }) =>
  p.appUserId ? `app:${p.appUserId}` : `rtk:${p.userId}`

/** A non-lead presenter re-admits a known student only if the lead has not after this long. */
const FALLBACK_ADMIT_MS = 4000

const storageKey = (roomId: number, session: string) => `live-admitted:${roomId}:${session}`

const sessionOf = (m: Meeting) => {
  const meta = m.meta as unknown as { sessionId?: string; meetingStartedTimestamp?: Date | string }
  if (meta?.sessionId) return String(meta.sessionId)
  const t = meta?.meetingStartedTimestamp ? new Date(meta.meetingStartedTimestamp).getTime() : 0
  return t ? String(t) : 'current'
}

const readList = (v: unknown): string[] => {
  if (typeof v !== 'string') return []
  try {
    const list = JSON.parse(v) as unknown
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export type Admission = {
  waiting: WaitingPerson[]
  admit: (p: WaitingPerson) => void
  admitAll: () => void
  deny: (p: WaitingPerson) => void
  /** Forget a student (removed from the class): they wait again if let back in later. */
  forget: (p: { appUserId?: string | number | null; userId: string }) => void
  busy: string | null
}

/**
 * Presenters: the waiting list, Admit / Deny, automatic re-admission of students already let
 * in this session, and a toast when someone new starts waiting. Students: does nothing.
 */
export function useAdmission({
  meeting,
  presenter,
  roomId,
  toast,
}: {
  meeting: Meeting
  presenter: boolean
  roomId: number
  toast: ToastFn
}): Admission {
  const waiting = useWaitlisted(meeting, presenter)
  const [busy, setBusy] = useState<string | null>(null)
  const session = useMemo(() => sessionOf(meeting), [meeting])
  const admittedRef = useRef<Set<string> | null>(null)

  // The admitted set, restored from this tab's storage for this class and live session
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

  const tellTeachers = useCallback(
    (change: { add?: string[]; remove?: string[] }, target?: string[]) => {
      const others = target ?? presenterPeerIds(meeting)
      if (!others.length) return
      void meeting.participants
        .broadcastMessage(
          MSG_ADMIT_STATE,
          // Payload values must be flat, so the lists travel as JSON text
          { add: JSON.stringify(change.add ?? []), remove: JSON.stringify(change.remove ?? []) },
          { participantIds: others },
        )
        .catch((): undefined => undefined)
    },
    [meeting],
  )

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

  /* ---------- teachers keep their lists in step ---------- */

  const fromPresenter = useCallback(
    (peerId: string) => {
      try {
        return isPresenterPreset(meeting.participants.joined.get(peerId)?.presetName)
      } catch {
        return false
      }
    },
    [meeting],
  )

  useMeetingEvent(
    meeting.participants,
    'broadcastedMessage',
    useCallback(
      ({
        type,
        payload,
        peerId,
      }: {
        type: string
        payload: Record<string, unknown>
        peerId: string
      }) => {
        if (!presenter || !fromPresenter(peerId)) return
        if (type === MSG_ADMIT_SYNC) {
          const all = [...admitted()]
          if (all.length) tellTeachers({ add: all }, [peerId])
          return
        }
        if (type === MSG_ADMIT_STATE) {
          const add = readList(payload.add)
          const remove = readList(payload.remove)
          if (add.length) remember(add)
          if (remove.length) forgetKeys(remove)
        }
      },
      [admitted, forgetKeys, fromPresenter, presenter, remember, tellTeachers],
    ),
  )

  // A teacher who joins (or reloads) asks the others whom they admitted
  useEffect(() => {
    if (!presenter) return
    void meeting.participants
      .broadcastMessage(MSG_ADMIT_SYNC, { at: Date.now() }, PRESENTERS)
      .catch((): undefined => undefined)
  }, [meeting, presenter])

  /* ---------- actions ---------- */

  const admit = useCallback(
    (p: WaitingPerson) => {
      setBusy(`admit-${p.peerId}`)
      try {
        meeting.participants.acceptWaitingRoomRequest(p.peerId)
        const key = admissionKey(p)
        remember([key])
        tellTeachers({ add: [key] })
      } catch (err) {
        toast(errorText(err), 'error')
      } finally {
        setBusy(null)
      }
    },
    [meeting, remember, tellTeachers, toast],
  )

  const admitAll = useCallback(() => {
    const list = meeting.participants.waitlisted.toArray() as unknown as {
      id: string
      userId: string
      customParticipantId?: string
    }[]
    if (!list.length) return
    setBusy('admit-all')
    void meeting.participants
      .acceptAllWaitingRoomRequest(list.map((p) => p.id))
      .then(() => {
        const keys = list.map((p) =>
          admissionKey({ appUserId: p.customParticipantId ?? null, userId: p.userId }),
        )
        remember(keys)
        tellTeachers({ add: keys })
      })
      .catch((err: unknown) => toast(errorText(err), 'error'))
      .finally(() => setBusy(null))
  }, [meeting, remember, tellTeachers, toast])

  const deny = useCallback(
    (p: WaitingPerson) => {
      setBusy(`deny-${p.peerId}`)
      const key = admissionKey(p)
      forgetKeys([key])
      tellTeachers({ remove: [key] })
      void meeting.participants
        .rejectWaitingRoomRequest(p.peerId)
        .catch((err: unknown) => toast(errorText(err), 'error'))
        .finally(() => setBusy(null))
    },
    [forgetKeys, meeting, tellTeachers, toast],
  )

  const forget = useCallback(
    (p: { appUserId?: string | number | null; userId: string }) => {
      const keys = [admissionKey(p), admissionKey({ userId: p.userId })]
      forgetKeys(keys)
      tellTeachers({ remove: keys })
    },
    [forgetKeys, tellTeachers],
  )

  /* ---------- re-admit known students; tell about new ones ---------- */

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
    if (fresh.length === 1)
      toast(`${fresh[0].name} is waiting to join. Open People to let them in.`)
    else if (fresh.length > 1)
      toast(`${fresh.length} students are waiting to join. Open People to let them in.`)
  }, [admitted, meeting, presenter, toast, waiting])

  return { waiting, admit, admitAll, deny, forget, busy }
}

/** Teachers: the "Waiting to join" list at the top of the People panel. */
export function WaitingSection({ admission }: { admission: Admission }) {
  const { waiting, admit, admitAll, deny, busy } = admission
  if (!waiting.length) return null
  return (
    <section className="waiting-section" aria-labelledby="waiting-title">
      <div className="waiting-head">
        <h3 id="waiting-title">Waiting to join ({waiting.length})</h3>
        {waiting.length > 1 ? (
          <button
            type="button"
            className="room-btn room-btn-accent"
            disabled={busy === 'admit-all'}
            onClick={admitAll}
          >
            Admit all
          </button>
        ) : null}
      </div>
      <ul className="people-list">
        {waiting.map((p) => (
          <li key={p.peerId} className="person is-waiting">
            <div className="person-line">
              <span className="person-avatar" aria-hidden>
                {initials(p.name)}
              </span>
              <span className="person-name">{p.name}</span>
            </div>
            <div className="allow-row">
              <button
                type="button"
                className="room-btn room-btn-accent"
                disabled={busy === `admit-${p.peerId}` || busy === 'admit-all'}
                onClick={() => admit(p)}
                aria-label={`Admit ${p.name}`}
              >
                Admit
              </button>
              <button
                type="button"
                className="room-btn"
                disabled={busy === `deny-${p.peerId}` || busy === 'admit-all'}
                onClick={() => deny(p)}
                aria-label={`Deny ${p.name}`}
              >
                Deny
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Teachers: a bar under the header while students wait and the People panel is closed. */
export function WaitingBanner({ count, onOpen }: { count: number; onOpen: () => void }) {
  if (!count) return null
  return (
    <button type="button" className="room-banner room-banner-action room-waiting" onClick={onOpen}>
      {count === 1 ? '1 student is' : `${count} students are`} waiting to join. Review
    </button>
  )
}
