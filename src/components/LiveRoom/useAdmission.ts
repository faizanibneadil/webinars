'use client'

// The class waiting room, teacher side.
//
// Students join with a preset that sends them to RealtimeKit's waiting room; a presenter lets
// them in (Admit / Admit all) or turns them away (Deny). Presenters remember whom they admitted
// during this live session (kept in step between teachers with broadcasts and in
// sessionStorage), so a student who drops and rejoins, or reloads the page, is let back in by
// the teachers' clients without asking again. Denied or removed students are forgotten, so they
// wait (or stay out) next time.

import { useCallback, useEffect, useState } from 'react'

import { errorText } from './roomUtils'
import type { ToastFn } from './Room/Toasts'
import { MSG_ADMIT_STATE, MSG_ADMIT_SYNC, isPresenterPreset } from './types'
import {
  type Meeting,
  type WaitingPerson,
  presenterPeerIds,
  useMeetingEvent,
  useWaitlisted,
} from './useMeeting'
import { admissionKey, readList, useAdmittedSet } from './useAdmittedSet'
import { useReadmitKnown } from './useReadmitKnown'
import { PRESENTERS } from './useStageAllowance'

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
  const { admitted, remember, forgetKeys } = useAdmittedSet(meeting, roomId)

  const tellTeachers = useCallback(
    (change: { add?: string[]; remove?: string[] }, target?: string[]) => {
      const others = target ?? presenterPeerIds(meeting)
      if (!others.length) return
      void meeting.participants
        .broadcastMessage(
          MSG_ADMIT_STATE,
          // Payload values must be flat, so the lists travel as JSON text
          {
            add: JSON.stringify(change.add ?? []),
            remove: JSON.stringify(change.remove ?? []),
          },
          { participantIds: others },
        )
        .catch((): undefined => undefined)
    },
    [meeting],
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
          admissionKey({
            appUserId: p.customParticipantId ?? null,
            userId: p.userId,
          }),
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

  useReadmitKnown({ meeting, presenter, waiting, admitted, toast })

  return { waiting, admit, admitAll, deny, forget, busy }
}
