'use client'

import Link from 'next/link'
import React, { useCallback, useEffect, useRef, useState } from 'react'

import { LocalTime } from '@/components/teacher/LocalTime'
import { BrandMark } from '@/components/ui/icons'
import { useServerActions } from '@/components/actions/ServerActionsProvider'
import { ApiError, unwrap } from '@/lib/actionResult'
import { site } from '@/lib/site'

import { IconCam, IconCamOff, IconMic, IconMicOff } from './icons'
import {
  type Devices,
  enterMeeting,
  getLiveStatus,
  initClient,
  leaveQuietly,
  loadSdk,
  isWaitlisted,
  postJoin,
  preloadSdk,
} from './joinFlow'
import { unlockAudio } from './media'
import { Room } from './Room'
import type { RoomClass, RoomRole } from './types'
import type { Meeting } from './useMeeting'

export type EndReason = 'ended' | 'removed' | 'left' | 'disconnected'

type Phase =
  | { kind: 'lobby' }
  | { kind: 'connecting'; label: string }
  | { kind: 'waiting' }
  /** Joined, but in the waiting room until a teacher lets you in */
  | { kind: 'admission'; meeting: Meeting; rejoin: boolean }
  /** A teacher did not let you in */
  | { kind: 'denied' }
  | { kind: 'rejoining'; attempt: number; at: number }
  | { kind: 'room'; meeting: Meeting; notice: string | null }
  | { kind: 'out'; reason: EndReason }
  | { kind: 'blocked'; heading: string; body: string }
  | { kind: 'error'; message: string }

/** Waiting room: ask the cheap status endpoint every 10-15 s (jittered). */
const WAIT_POLL_MS = 10_000
const WAIT_JITTER_MS = 5_000
/** Automatic rejoin after the connection drops: tries and the wait before each. */
const REJOIN_DELAYS_MS = [2_000, 4_000, 8_000]

const errorText = (err: unknown) =>
  err instanceof Error && err.message ? err.message : 'Something went wrong. Please try again.'

/** Prepared before the click: a join token and an initialised (not joined) client. */
type Prepared = { meeting: Promise<Meeting>; devices: Devices }

/**
 * The live class room: lobby, waiting screen, the room itself and the screens after it.
 * The server page has already checked that this user may enter.
 */
export function LiveRoom({
  room,
  role,
  me,
  backHref,
  mock,
}: {
  room: RoomClass
  role: RoomRole
  me: { id: number; name: string }
  backHref: string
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
  const rejoinsRef = useRef(0)
  const devicesRef = useRef(devices)
  useEffect(() => {
    devicesRef.current = devices
  }, [devices])

  /** Token + client for a live class (not joined). Starts the permission prompt for teachers. */
  const prepare = useCallback(
    (d: Devices, onBusy?: (s: number) => void): Prepared => {
      const meeting: Promise<Meeting> = mock
        ? import('./mockMeeting').then(
            ({ createMockMeeting }) => createMockMeeting(role, me.name, d) as unknown as Meeting,
          )
        : // The SDK chunk and the token load at the same time
          Promise.all([postJoin(liveActions, room.id, onBusy), loadSdk()]).then(([join]) =>
            initClient(join, room, d),
          )
      // Not awaited here: errors surface when the click uses it
      meeting.catch((): undefined => undefined)
      return { meeting, devices: d }
    },
    [liveActions, me.name, mock, role, room],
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

  const toPhase = useCallback(
    (err: unknown): Phase => {
      if (err instanceof ApiError) {
        if (err.code === 'not_started') return { kind: 'waiting' }
        if (err.code === 'ended') return { kind: 'out', reason: 'ended' }
        if (err.code === 'removed')
          return {
            kind: 'blocked',
            heading: 'You were removed from this class',
            body: 'Your teacher removed you from the live room. Talk to your teacher if you think this was a mistake.',
          }
        if (err.code === 'cancelled')
          return {
            kind: 'blocked',
            heading: 'This class was cancelled',
            body: 'Your teacher cancelled this class.',
          }
        if (err.code === 'draft')
          return {
            kind: 'blocked',
            heading: 'This class is still a draft',
            body: 'Schedule the class from its page first, then start it here.',
          }
        if (err.code === 'realtime_busy')
          return {
            kind: 'error',
            message: 'The live class service is busy right now. Please try again in a minute.',
          }
        if (err.code === 'realtime_not_configured' || err.status === 503)
          return {
            kind: 'blocked',
            heading: 'Live classes are not set up yet',
            body: presenter
              ? 'The video service (Cloudflare RealtimeKit) has no app id or API token yet. Ask the admin to add them.'
              : 'The video service is not ready yet. Please tell your teacher.',
          }
        if (err.status === 403 || err.status === 401)
          return { kind: 'blocked', heading: 'This room is closed to you', body: err.message }
      }
      return { kind: 'error', message: errorText(err) }
    },
    [presenter],
  )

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
      let meeting: Meeting
      if (!early) meeting = await fresh()
      else {
        // The client the lobby prepared. One made for other devices is still fine:
        // enterMeeting switches mic and camera after joining.
        try {
          meeting = await early.meeting
        } catch {
          // Its token may be stale (class restarted, token expired): get a new one once
          meeting = await fresh()
        }
      }
      const entered = await enterMeeting(meeting, presenter, d)
      meetingRef.current = meeting
      // Students wait until a teacher lets them in (a teacher's client lets a student back in
      // on its own when they were already admitted this session)
      if (entered === 'waitlisted')
        return { kind: 'admission', meeting, rejoin: Boolean(opts.rejoin) }
      return { kind: 'room', meeting, notice: opts.rejoin ? 'Reconnected.' : null }
    },
    [liveActions, mock, prepare, presenter, room.id, status],
  )

  const connectWith = useCallback(
    async (opts: { live?: boolean }) => {
      rejoinsRef.current = 0
      try {
        setPhase(await joinFlow(opts))
      } catch (err) {
        setPhase(toPhase(err))
      }
    },
    [joinFlow, toPhase],
  )
  // A click (Join, Try again, Join again): unlock sound in the click itself, so the class sound
  // can start without another click once the room opens
  const connect = useCallback((): void => {
    unlockAudio()
    void connectWith({})
  }, [connectWith])

  // Waiting room: poll the cheap status endpoint (10-15 s, jittered, only while visible) and
  // join only once the class is live. No /join calls while waiting.
  const connectRef = useRef(connectWith)
  useEffect(() => {
    connectRef.current = connectWith
  }, [connectWith])
  useEffect(() => {
    if (phase.kind !== 'waiting') return
    let timer = 0
    let stopped = false
    const poll = async (): Promise<void> => {
      window.clearTimeout(timer)
      if (stopped) return
      if (document.visibilityState === 'visible') {
        try {
          const s = await getLiveStatus(liveActions, room.id)
          if (stopped) return
          // The mock has no RealtimeKit (canJoin is false): the status alone decides
          if (s.status === 'live' && (s.canJoin || mock)) {
            setStatus('live')
            stopped = true
            return void connectRef.current({ live: true })
          }
          if (s.status === 'ended') return setPhase({ kind: 'out', reason: 'ended' })
          if (s.status === 'cancelled')
            return setPhase({
              kind: 'blocked',
              heading: 'This class was cancelled',
              body: 'Your teacher cancelled this class.',
            })
        } catch (err) {
          if (err instanceof ApiError && (err.status === 401 || err.status === 403))
            return setPhase(toPhase(err))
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
  }, [liveActions, mock, phase.kind, room.id, toPhase])

  // Leave the meeting when the tab closes (pagehide runs where unmount does not) or the page
  // goes away; drop a prepared client that was never used
  useEffect(() => {
    const onHide = () => {
      leaveQuietly(meetingRef.current)
      meetingRef.current = null
    }
    // Back/forward cache: a restored page holds a room we already left, so load it fresh
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload()
    }
    window.addEventListener('pagehide', onHide)
    window.addEventListener('pageshow', onShow)
    return () => {
      window.removeEventListener('pagehide', onHide)
      window.removeEventListener('pageshow', onShow)
      onHide()
      void preparedRef.current?.meeting.then(leaveQuietly, (): undefined => undefined)
      preparedRef.current = null
    }
  }, [])

  // Waiting room: the SDK joins us by itself once a teacher says yes, or leaves on a no.
  // A "no" is final for this attempt: no automatic retry (the student can ask again).
  const admissionMeeting = phase.kind === 'admission' ? phase.meeting : null
  const admissionRejoin = phase.kind === 'admission' && phase.rejoin
  const rejoinRef = useRef<() => void>(() => undefined)
  useEffect(() => {
    const m = admissionMeeting
    if (!m) return
    const self = m.self as unknown as {
      on: (e: string, fn: (...a: never[]) => void) => unknown
      off: (e: string, fn: (...a: never[]) => void) => unknown
    }
    const toRoom = () =>
      setPhase({
        kind: 'room',
        meeting: m,
        notice: admissionRejoin ? 'Reconnected.' : 'Your teacher let you in.',
      })
    const onJoined = () => toRoom()
    const onLeft = ({ state }: { state: string }) => {
      meetingRef.current = null
      if (state === 'rejected') return setPhase({ kind: 'denied' })
      if (state === 'ended') return setPhase({ kind: 'out', reason: 'ended' })
      if (state === 'kicked') return setPhase({ kind: 'out', reason: 'removed' })
      if (state === 'disconnected' || state === 'failed') return rejoinRef.current()
      setPhase({ kind: 'out', reason: 'left' })
    }
    self.on('roomJoined', onJoined)
    self.on('roomLeft', onLeft)
    // Let in between join() and now
    if (m.self.roomJoined && !isWaitlisted(m)) toRoom()
    if (mock) (window as unknown as { __mockAdmission?: unknown }).__mockAdmission = m
    return () => {
      self.off('roomJoined', onJoined)
      self.off('roomLeft', onLeft)
    }
  }, [admissionMeeting, admissionRejoin, mock])

  // Connection lost: try to rejoin on our own (3 times, waiting longer each time) before
  // showing "Connection lost"
  const rejoin = useCallback(() => {
    const attempt = rejoinsRef.current
    if (attempt >= REJOIN_DELAYS_MS.length) {
      rejoinsRef.current = 0
      return setPhase({ kind: 'out', reason: 'disconnected' })
    }
    rejoinsRef.current = attempt + 1
    setPhase({
      kind: 'rejoining',
      attempt: attempt + 1,
      at: Date.now() + REJOIN_DELAYS_MS[attempt],
    })
  }, [])
  useEffect(() => {
    rejoinRef.current = rejoin
  }, [rejoin])
  const rejoinAt = phase.kind === 'rejoining' ? phase.at : 0
  useEffect(() => {
    if (!rejoinAt) return
    const t = window.setTimeout(
      async () => {
        try {
          const next = await joinFlow({ rejoin: true, live: true })
          rejoinsRef.current = 0
          setPhase(next)
        } catch (err) {
          // Out of the class for a reason a retry cannot fix (ended, removed, ...)
          if (err instanceof ApiError && err.status >= 400 && err.status < 500)
            return setPhase(toPhase(err))
          rejoin()
        }
      },
      Math.max(0, rejoinAt - Date.now()),
    )
    return () => window.clearTimeout(t)
  }, [joinFlow, rejoin, rejoinAt, toPhase])

  const onExit = useCallback(
    (reason: EndReason) => {
      meetingRef.current = null
      if (reason === 'disconnected') return rejoin()
      setPhase({ kind: 'out', reason })
    },
    [rejoin],
  )

  if (phase.kind === 'room') {
    return (
      <Room
        meeting={phase.meeting}
        room={room}
        role={role}
        mock={mock}
        onExit={onExit}
        notice={phase.notice}
      />
    )
  }

  return (
    <main className="room-screen">
      <Link href="/dashboard" className="room-screen-brand" aria-label={`${site.name} home`}>
        <BrandMark /> <span>{site.name}</span>
      </Link>
      <div className="room-screen-body" aria-live="polite">
        <p className="room-screen-class">{room.title}</p>
        {phase.kind === 'lobby' ? (
          <Lobby
            presenter={presenter}
            status={status}
            startTime={room.startTime}
            devices={devices}
            setDevices={setDevices}
            onJoin={connect}
            mock={mock}
          />
        ) : null}
        {phase.kind === 'connecting' ? (
          <>
            <h1>{phase.label}…</h1>
            <p>Connecting to the class. This takes a few seconds.</p>
            <div className="room-spinner" aria-hidden />
          </>
        ) : null}
        {phase.kind === 'rejoining' ? (
          <>
            <h1>Reconnecting…</h1>
            <p>
              Your connection dropped. Joining again <Countdown at={phase.at} /> (try{' '}
              {phase.attempt} of {REJOIN_DELAYS_MS.length}).
            </p>
            <div className="room-spinner" aria-hidden />
            <div className="room-screen-actions">
              <Link className="room-screen-link" href={backHref}>
                Go back
              </Link>
            </div>
          </>
        ) : null}
        {phase.kind === 'waiting' ? (
          <>
            <h1>Your teacher has not started yet</h1>
            <p>
              {room.startTime ? (
                <>
                  The class is set for <LocalTime iso={room.startTime} />.{' '}
                </>
              ) : null}
              Keep this page open. You will join as soon as the class goes live.
            </p>
            <div className="room-spinner" aria-hidden />
          </>
        ) : null}
        {phase.kind === 'admission' ? (
          <>
            <h1>Waiting for the teacher to let you in</h1>
            <p>
              Your teacher can see that you are here. Keep this page open: the class opens as soon
              as they let you in.
            </p>
            <div className="room-spinner" aria-hidden />
            <div className="room-screen-actions">
              <Link className="room-screen-link" href={backHref}>
                Leave
              </Link>
            </div>
          </>
        ) : null}
        {phase.kind === 'denied' ? (
          <>
            <h1>Your teacher did not let you in</h1>
            <p>
              You are not in the class. If you think this was a mistake, talk to your teacher, then
              ask to join again.
            </p>
            <div className="room-screen-actions">
              <button type="button" className="btn btn-primary" onClick={connect}>
                Ask to join again
              </button>
              <Link className="room-screen-link" href={backHref}>
                Go back
              </Link>
            </div>
          </>
        ) : null}
        {phase.kind === 'out' ? (
          <OutScreen
            reason={phase.reason}
            presenter={presenter}
            backHref={backHref}
            onRejoin={connect}
          />
        ) : null}
        {phase.kind === 'blocked' ? (
          <>
            <h1>{phase.heading}</h1>
            <p>{phase.body}</p>
            <Link className="btn btn-primary" href={backHref}>
              Go back
            </Link>
          </>
        ) : null}
        {phase.kind === 'error' ? (
          <>
            <h1>Could not join the class</h1>
            <p>{phase.message}</p>
            <div className="room-screen-actions">
              <button type="button" className="btn btn-primary" onClick={connect}>
                Try again
              </button>
              <Link className="room-screen-link" href={backHref}>
                Go back
              </Link>
            </div>
          </>
        ) : null}
      </div>
    </main>
  )
}

/** "in 4 s", counting down to `at`. */
function Countdown({ at }: { at: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(t)
  }, [])
  const s = Math.max(0, Math.ceil((at - now) / 1000))
  return <>{s ? `in ${s} s` : 'now'}</>
}

function OutScreen({
  reason,
  presenter,
  backHref,
  onRejoin,
}: {
  reason: EndReason
  presenter: boolean
  backHref: string
  onRejoin: () => void
}) {
  const text: Record<EndReason, { h: string; p: string; rejoin: boolean }> = {
    ended: {
      h: 'This class has ended',
      p: presenter
        ? 'Everyone has left the room. Recordings show on the class page once they are copied.'
        : 'Thanks for joining. If the teacher shares the recording, you will find it under Recordings.',
      rejoin: false,
    },
    removed: {
      h: 'You were removed from the class',
      p: 'The teacher took you out of the live room. If this was a mistake, try joining again.',
      rejoin: true,
    },
    left: {
      h: 'You left the class',
      p: 'The class is still running. You can join again.',
      rejoin: true,
    },
    disconnected: {
      h: 'Connection lost',
      p: 'We could not reconnect you. Check your internet, then join again.',
      rejoin: true,
    },
  }
  const t = text[reason]
  return (
    <>
      <h1>{t.h}</h1>
      <p>{t.p}</p>
      <div className="room-screen-actions">
        {t.rejoin ? (
          <button type="button" className="btn btn-primary" onClick={onRejoin}>
            Join again
          </button>
        ) : null}
        <Link className={t.rejoin ? 'room-screen-link' : 'btn btn-primary'} href={backHref}>
          Go back
        </Link>
      </div>
    </>
  )
}

function Lobby({
  presenter,
  status,
  startTime,
  devices,
  setDevices,
  onJoin,
  mock,
}: {
  presenter: boolean
  status: RoomClass['status']
  startTime: string | null
  devices: { audio: boolean; video: boolean }
  setDevices: (d: { audio: boolean; video: boolean }) => void
  onJoin: () => void
  mock: boolean
}) {
  const live = status === 'live'
  let heading = 'Ready to join?'
  let body =
    'You join with your microphone and camera off. Your teacher lets you in, then you can raise your hand to ask to speak.'
  let action = 'Join class'
  if (presenter) {
    if (status === 'draft') {
      heading = 'This class is still a draft'
      body = 'Schedule it from the class page first, then start it here.'
    } else if (live) {
      heading = 'Your class is live'
      body = 'Pick what to turn on, then enter the room.'
      action = 'Enter class'
    } else if (status === 'ended') {
      heading = 'This class has ended'
      body = 'You can open it again if you need more time. Students can join while it is live.'
      action = 'Open class again'
    } else {
      heading = 'Start your class'
      body = 'Students can join as soon as you start. Pick what to turn on first.'
      action = 'Start class'
    }
  } else if (!live && startTime) {
    body =
      'The class opens when your teacher starts it, and your teacher lets you in. You can wait here.'
  }

  return (
    <>
      <h1>{heading}</h1>
      <p>
        {body}
        {!presenter && !live && startTime ? (
          <>
            {' '}
            Starts <LocalTime iso={startTime} />.
          </>
        ) : null}
      </p>
      {presenter && status !== 'draft' ? (
        <div className="lobby-devices" role="group" aria-label="Join with">
          <button
            type="button"
            className={`lobby-device${devices.audio ? ' is-on' : ''}`}
            aria-pressed={devices.audio}
            onClick={() => setDevices({ ...devices, audio: !devices.audio })}
          >
            {devices.audio ? <IconMic /> : <IconMicOff />}
            <span>{devices.audio ? 'Mic on' : 'Mic off'}</span>
          </button>
          <button
            type="button"
            className={`lobby-device${devices.video ? ' is-on' : ''}`}
            aria-pressed={devices.video}
            onClick={() => setDevices({ ...devices, video: !devices.video })}
          >
            {devices.video ? <IconCam /> : <IconCamOff />}
            <span>{devices.video ? 'Camera on' : 'Camera off'}</span>
          </button>
        </div>
      ) : null}
      {presenter && status === 'draft' && !mock ? null : (
        <button type="button" className="btn btn-primary room-join" onClick={onJoin}>
          {action}
        </button>
      )}
      {mock ? <p className="room-mock-note">Simulated meeting (development only).</p> : null}
    </>
  )
}
