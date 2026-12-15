'use client'

import { type MutableRefObject, useCallback, useEffect, useRef, useState } from 'react'

import type { Person } from './people'
import { allowanceText, errorText, readAllowance, sameAllowance, waitFor } from './roomUtils'
import type { ToastFn } from './Toasts'
import type { StageAllowance } from './types'
import {
  DEFAULT_ALLOWANCE,
  MSG_ALLOW_STATE,
  MSG_ALLOW_SYNC,
  MSG_CLASS_ENDED,
  MSG_STAGE_ALLOW,
  isPresenterPreset,
} from './types'
import { type Meeting, useMeetingEvent } from './useMeeting'

/**
 * What students may use on stage (mic, camera or both), kept in step between teachers with
 * broadcast messages, and enforced: the student turns on only what was allowed, and the lead
 * teacher turns off anything else.
 */
export function useStageAllowance({
  meeting,
  presenter,
  toast,
  endedRef,
  people,
  me,
  myStage,
  tick,
}: {
  meeting: Meeting
  presenter: boolean
  toast: ToastFn
  endedRef: MutableRefObject<boolean>
  people: Person[]
  me: Person
  myStage: string
  tick: number
}) {
  const [allowance, setAllowance] = useState<StageAllowance>(DEFAULT_ALLOWANCE)
  const [allowances, setAllowances] = useState<Record<string, StageAllowance>>({})
  const leavingRef = useRef(false)
  const onStageRef = useRef(false)
  const allowancesRef = useRef(allowances)
  useEffect(() => {
    allowancesRef.current = allowances
  }, [allowances])
  // Student: when the hand went up, and when the teacher's allowance last arrived
  const requestedAtRef = useRef(0)
  const allowanceAtRef = useRef(0)

  /** Only presenters may send class messages (a student could send them from the console). */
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
        if (!fromPresenter(peerId)) return
        if (type === MSG_CLASS_ENDED) {
          endedRef.current = true
          return
        }
        if (type === MSG_STAGE_ALLOW) {
          const a = readAllowance(payload)
          const userId = typeof payload.userId === 'string' ? payload.userId : null
          if (!a || !userId) return
          if (presenter) {
            // Another teacher allowed a student: keep every teacher's list the same
            setAllowances((m) => ({ ...m, [userId]: a }))
          } else if (userId === meeting.self.userId) {
            allowanceAtRef.current = Date.now()
            setAllowance(a)
          }
          return
        }
        if (!presenter) return
        if (type === MSG_ALLOW_SYNC) {
          if (!Object.keys(allowancesRef.current).length) return
          void meeting.participants
            .broadcastMessage(
              MSG_ALLOW_STATE,
              // Payload values must be flat, so the list travels as JSON text
              { allowances: JSON.stringify(allowancesRef.current) },
              { participantIds: [peerId] },
            )
            .catch((): undefined => undefined)
          return
        }
        if (type === MSG_ALLOW_STATE) {
          let list: unknown = null
          try {
            list = typeof payload.allowances === 'string' ? JSON.parse(payload.allowances) : null
          } catch {
            return
          }
          if (!list || typeof list !== 'object') return
          const incoming: Record<string, StageAllowance> = {}
          for (const [uid, v] of Object.entries(list as Record<string, unknown>)) {
            const a = readAllowance(v)
            if (a) incoming[uid] = a
          }
          // What this teacher already set wins
          setAllowances((m) => ({ ...incoming, ...m }))
        }
      },
      [endedRef, fromPresenter, meeting, presenter],
    ),
  )

  // A teacher who joins (or reloads) asks the other teachers what they allowed
  useEffect(() => {
    if (!presenter) return
    void meeting.participants
      .broadcastMessage(MSG_ALLOW_SYNC, { at: Date.now() })
      .catch((): undefined => undefined)
  }, [meeting, presenter])

  useMeetingEvent(
    meeting.stage,
    'stageStatusUpdate',
    useCallback(
      (status: string) => {
        if (presenter) return
        // The teacher said yes: step onto the stage
        if (status === 'ACCEPTED_TO_JOIN_STAGE') {
          // The allowance message can arrive just after the yes: wait for it briefly, so the
          // student does not start with the default (mic) when only the camera was allowed
          void waitFor(() => allowanceAtRef.current >= requestedAtRef.current, 2000)
            .then(() => meeting.stage.join())
            .catch((err: unknown) => toast(errorText(err), 'error'))
        }
        if (status === 'OFF_STAGE' && leavingRef.current === false && onStageRef.current) {
          toast('You are back in the audience.')
        }
        leavingRef.current = false
      },
      [meeting, presenter, toast],
    ),
  )

  // A student on stage: turn on what the teacher allowed, and keep the rest off
  const prevOnStage = useRef(false)
  const prevAllowance = useRef<StageAllowance>(allowance)
  useEffect(() => {
    if (presenter) return
    const onStage = myStage === 'ON_STAGE'
    if (onStage && !prevOnStage.current) {
      toast(`You are on stage. ${allowanceText(allowance)}`)
      if (allowance.audio) meeting.self.enableAudio().catch((): undefined => undefined)
      if (allowance.video) meeting.self.enableVideo().catch((): undefined => undefined)
    } else if (onStage && !sameAllowance(allowance, prevAllowance.current)) {
      // The teacher changed what this student may use while on stage
      toast(`Your teacher changed your access. ${allowanceText(allowance)}`)
    }
    if (onStage) {
      if (!allowance.audio && meeting.self.audioEnabled) void meeting.self.disableAudio()
      if (!allowance.video && meeting.self.videoEnabled) void meeting.self.disableVideo()
    }
    if (!onStage && prevOnStage.current) setAllowance(DEFAULT_ALLOWANCE)
    prevOnStage.current = onStage
    prevAllowance.current = allowance
    onStageRef.current = onStage
  }, [allowance, meeting, myStage, presenter, toast])

  // Teachers: RealtimeKit lets a student on stage send both mic and camera, so the lead teacher
  // (one per room, so teachers don't fight) turns off whatever that student was not allowed.
  // A short grace period lets a new allowance reach every teacher first.
  const enforceTimers = useRef(new Map<string, number>())
  useEffect(() => {
    if (!presenter) return
    const teacherPeers = people
      .filter((p) => p.presenter)
      .map((p) => p.peerId)
      .sort()
    if (teacherPeers[0] !== me.peerId) return
    for (const p of people) {
      if (p.presenter || p.isSelf || !p.onStage || !p.remote) continue
      const allowed = allowances[p.userId] ?? DEFAULT_ALLOWANCE
      for (const kind of ['audio', 'video'] as const) {
        const key = `${p.peerId}:${kind}`
        if (!p[kind] || allowed[kind] || enforceTimers.current.has(key)) continue
        const remote = p.remote
        const userId = p.userId
        const timer = window.setTimeout(() => {
          enforceTimers.current.delete(key)
          const now = allowancesRef.current[userId] ?? DEFAULT_ALLOWANCE
          if (now[kind] || String(remote.stageStatus) !== 'ON_STAGE') return
          if (kind === 'audio' && remote.audioEnabled)
            void remote.disableAudio().catch((): undefined => undefined)
          if (kind === 'video' && remote.videoEnabled)
            void remote.disableVideo().catch((): undefined => undefined)
        }, 2500)
        enforceTimers.current.set(key, timer)
      }
    }
    // people is rebuilt on every meeting change (tick)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, allowances, presenter, me.peerId])
  useEffect(() => {
    const timers = enforceTimers.current
    return () => timers.forEach((t) => window.clearTimeout(t))
  }, [])

  return { allowance, allowances, setAllowances, requestedAtRef, leavingRef }
}
