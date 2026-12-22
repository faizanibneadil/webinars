'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import { useServerActions } from '@/providers/ServerActions'
import { ApiError, unwrap } from '@/utilities/unwrap'

import {
  type Devices,
  enterMeeting,
  getLiveStatus,
  initClient,
  leaveQuietly,
  loadSdk,
  postJoin,
  preloadSdk,
} from './joinFlow'
import { unlockAudio } from './media'
import { type EndReason, type Phase, phaseForError } from './phases'
import type { RoomClass, RoomRole } from './types'
import { useAdmissionWatch } from './useAdmissionWatch'
import { useAutoRejoin } from './useAutoRejoin'
import { useLeaveWithPage } from './useLeaveWithPage'
import type { Meeting } from './useMeeting'
import { useStuckReconnect } from './useStuckReconnect'
import { useWaitAgain } from './useWaitAgain'
import { useWaitingPoll } from './useWaitingPoll'

/** Prepared before the click: a join token and an initialised (not joined) client. */
export type Prepared = { meeting: Promise<Meeting>; devices: Devices }

/**
 * Everything between opening the page and being in the room: lobby, starting the class,
 * waiting for it to start, waiting to be let in, automatic rejoin, and the screens after.
 */
export function useLiveRoomPhase({
  room,
  role,
  me,
  mock,
}: {
  room: RoomClass
  role: RoomRole
  me: { id: number; name: string }
  mock: boolean
}) {
  const presenter = role === 'presenter'
  const { live: liveActions } = useServerActions()
  const [status, setStatus] = useState(room.status)
  // A student opening an ended class goes straight to the "ended" screen (no join lobby)
  const [phase, setPhase] = useState<Phase>(() =>
    !presenter && room.status === 'ended' ? { kind: 'out', reason: 'ended' } : { kind: 'lobby' },
  )
  const [devices, setDevices] = useState<Devices>({ audio: presenter, video: presenter })
  const meetingRef = useRef<Meeting | null>(null)
  const preparedRef = useRef<Prepared | null>(null)
  const devicesRef = useRef(devices)
  useEffect(() => {
    devicesRef.current = devices
  }, [devices])

  /**
   * Leave the current meeting for good. A client that is only forgotten keeps its connection
   * and reconnects by itself, so the same person would be in the class twice.
   */
  const dropMeeting = useCallback(() => {
    const m = meetingRef.current
    meetingRef.current = null
    leaveQuietly(m)
  }, [])

  const goneRef = useLeaveWithPage({ dropMeeting, preparedRef })

  const toPhase = useCallback((err: unknown) => phaseForError(err, presenter), [presenter])

  /** Token + client for a live class (not joined). Starts the permission prompt for teachers. */
  const prepare = useCallback(
    (d: Devices, onBusy?: (s: number) => void): Prepared => {
      const meeting: Promise<Meeting> = mock
        ? import('./mockMeeting').then(
            ({ createMockMeeting }) => createMockMeeting(role, me, room, d) as unknown as Meeting,
          )
        : // The SDK chunk and the token load at the same time
          Promise.all([postJoin(liveActions, room.id, onBusy), loadSdk()]).then(([join]) =>
            initClient(join, d),
          )
      // Not awaited here: errors surface when the click uses it
      meeting.catch((): undefined => undefined)
      return { meeting, devices: d }
    },
    [liveActions, me, mock, role, room],
  )

  // Lobby: preload the SDK, and for a live class get the token and client ready now
  const lobby = phase.kind === 'lobby'
  useEffect(() => {
    if (!lobby) return
    const cancel = mock ? (): undefined => undefined : preloadSdk()
    if (status === 'live' && !preparedRef.current) {
      // Students join with mic and camera off; teachers with what the lobby shows
      preparedRef.current = prepare(presenter ? devicesRef.current : { audio: false, video: false })
    }
    return cancel
  }, [lobby, mock, prepare, presenter, status])

  /**
   * Get into the room. Returns the phase to show (the room on success). Throws on errors.
   * Uses the client the lobby prepared when there is one; otherwise does the steps now,
   * in parallel where they don't depend on each other.
   */
  const joinFlow = useCallback(
    async (opts: { rejoin?: boolean; live?: boolean } = {}): Promise<Phase> => {
      const d = devicesRef.current
      const busy = (s: number) =>
        setPhase({ kind: 'connecting', label: `The class service is busy. Trying again in ${s} s` })
      let live = Boolean(opts.live) || status === 'live'
      if (!live && !presenter) {
        // The page may be older than the class: ask before showing the waiting room
        if (mock) return status === 'ended' ? { kind: 'out', reason: 'ended' } : { kind: 'waiting' }
        const s = await getLiveStatus(liveActions, room.id)
        if (s.status === 'ended') return { kind: 'out', reason: 'ended' }
        if (s.status === 'cancelled')
          throw new ApiError('This class was cancelled.', 409, {}, 'cancelled')
        if (s.status !== 'live') return { kind: 'waiting' }
        setStatus('live')
        live = true
      }
      if (!live && presenter && !mock) {
        setPhase({ kind: 'connecting', label: 'Starting the class' })
        // The SDK chunk loads while the server starts the class
        void loadSdk().catch((): undefined => undefined)
        await unwrap(liveActions.start(room.id, { restart: status === 'ended' }))
        setStatus('live')
      }
      if (!opts.rejoin) setPhase({ kind: 'connecting', label: 'Joining the class' })
      const early = opts.rejoin ? null : preparedRef.current
      preparedRef.current = null
      const fresh = () => prepare(presenter ? d : { audio: false, video: false }, busy).meeting
      // The client the lobby prepared. One made for other devices is still fine: enterMeeting
      // switches mic and camera after joining. Its token may be stale (class restarted, token
      // expired): get a new one once.
      const meeting = await (early ? early.meeting.catch(fresh) : fresh())
      if (goneRef.current) {
        leaveQuietly(meeting)
        throw new Error('The page was closed.')
      }
      meetingRef.current = meeting
      let entered: Awaited<ReturnType<typeof enterMeeting>>
      try {
        entered = await enterMeeting(meeting, presenter, d)
      } catch (err) {
        dropMeeting()
        throw err
      }
      // Students wait until a teacher lets them in (a teacher's client lets a student back in
      // on its own when they were already admitted this session)
      if (entered === 'waitlisted')
        return { kind: 'admission', meeting, rejoin: Boolean(opts.rejoin) }
      return { kind: 'room', meeting, notice: opts.rejoin ? 'Reconnected.' : null }
    },
    [dropMeeting, goneRef, liveActions, mock, prepare, presenter, room.id, status],
  )

  const rejoinJoin = useCallback(() => joinFlow({ rejoin: true, live: true }), [joinFlow])
  const { rejoin, reset } = useAutoRejoin({
    phase,
    setPhase,
    join: rejoinJoin,
    phaseForError: toPhase,
  })

  const connectWith = useCallback(
    async (opts: { live?: boolean }) => {
      reset()
      try {
        setPhase(await joinFlow(opts))
      } catch (err) {
        setPhase(toPhase(err))
      }
    },
    [joinFlow, reset, toPhase],
  )
  // A click (Join, Try again, Join again): unlock sound in the click itself, so the class sound
  // can start without another click once the room opens
  const connect = useCallback((): void => {
    unlockAudio()
    void connectWith({})
  }, [connectWith])

  useWaitingPoll({
    active: phase.kind === 'waiting',
    liveActions,
    roomId: room.id,
    mock,
    onLive: () => {
      setStatus('live')
      void connectWith({ live: true })
    },
    setPhase,
    phaseForError: toPhase,
  })

  useAdmissionWatch({
    meeting: phase.kind === 'admission' ? phase.meeting : null,
    rejoin: phase.kind === 'admission' && phase.rejoin,
    mock,
    setPhase,
    onGone: dropMeeting,
    onDisconnect: rejoin,
  })
  useWaitAgain({ meeting: phase.kind === 'room' ? phase.meeting : null, setPhase })

  const onExit = useCallback(
    (reason: EndReason) => {
      // Already out: closing the old connection below reports "left" once more
      if (!meetingRef.current) return
      dropMeeting()
      if (reason === 'disconnected') return rejoin()
      setPhase({ kind: 'out', reason })
    },
    [dropMeeting, rejoin],
  )
  useStuckReconnect(
    phase.kind === 'room' || phase.kind === 'admission' ? phase.meeting : null,
    () => onExit('disconnected'),
  )

  return { phase, status, devices, setDevices, connect, onExit }
}
