'use client'

import Link from 'next/link'
import React, { useCallback, useEffect, useRef, useState } from 'react'

import { LocalTime } from '@/components/teacher/LocalTime'
import { BrandMark } from '@/components/ui/icons'
import { ApiError, api } from '@/lib/api'
import { site } from '@/lib/site'

import { IconCam, IconCamOff, IconMic, IconMicOff } from './icons'
import { Room } from './Room'
import type { RoomClass, RoomRole } from './types'
import { WHITEBOARD_PLUGIN_ID, WHITEBOARD_URL } from './types'
import type { Meeting } from './useMeeting'

type JoinResponse = {
  authToken: string
  role: RoomRole
  preset: string
  webinar: { status: RoomClass['status'] }
}

export type EndReason = 'ended' | 'removed' | 'left' | 'disconnected'

type Phase =
  | { kind: 'lobby' }
  | { kind: 'connecting'; label: string }
  | { kind: 'waiting' }
  | { kind: 'room'; meeting: Meeting }
  | { kind: 'out'; reason: EndReason }
  | { kind: 'blocked'; heading: string; body: string }
  | { kind: 'error'; message: string }

const WAIT_POLL_MS = 15_000

const BOARD_ICON =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#0e2a22" stroke-width="1.8"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20l4-4 4 4"/></svg>',
  )

/** The Cloudflare-hosted whiteboard plugin: one iframe per meeting, token in the URL fragment. */
const createWhiteboardFrame = (authToken: string): HTMLIFrameElement => {
  const iframe = document.createElement('iframe')
  iframe.title = 'Whiteboard'
  iframe.style.width = '100%'
  iframe.style.height = '100%'
  iframe.style.border = 'none'
  iframe.allow = 'clipboard-read; clipboard-write'
  iframe.referrerPolicy = 'no-referrer'
  iframe.src = `${WHITEBOARD_URL}#authToken=${encodeURIComponent(authToken)}`
  return iframe
}

const errorText = (err: unknown) =>
  err instanceof Error && err.message ? err.message : 'Something went wrong. Please try again.'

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
  const [status, setStatus] = useState(room.status)
  // A student opening an ended class goes straight to the "ended" screen (no join lobby)
  const [phase, setPhase] = useState<Phase>(() =>
    !presenter && room.status === 'ended' ? { kind: 'out', reason: 'ended' } : { kind: 'lobby' },
  )
  const [devices, setDevices] = useState({ audio: presenter, video: presenter })
  const meetingRef = useRef<Meeting | null>(null)

  const connect = useCallback(async () => {
    try {
      let meeting: Meeting
      if (mock) {
        // Simulate the join API's answers for a class that is not live
        if (!presenter && status === 'ended') return setPhase({ kind: 'out', reason: 'ended' })
        if (!presenter && status !== 'live') return setPhase({ kind: 'waiting' })
        setPhase({ kind: 'connecting', label: 'Joining the class' })
        const { createMockMeeting } = await import('./mockMeeting')
        meeting = createMockMeeting(role, me.name, devices) as unknown as Meeting
        await meeting.join()
        if (presenter && devices.audio)
          await meeting.self.enableAudio().catch((): undefined => undefined)
        if (presenter && devices.video)
          await meeting.self.enableVideo().catch((): undefined => undefined)
      } else {
        if (presenter && status !== 'live') {
          setPhase({ kind: 'connecting', label: 'Starting the class' })
          await api(`/webinars/${room.id}/start`, {
            method: 'POST',
            body: status === 'ended' ? { restart: true } : {},
          })
          setStatus('live')
        }
        setPhase({ kind: 'connecting', label: 'Joining the class' })
        const join = await api<JoinResponse>(`/webinars/${room.id}/join`, { method: 'POST' })
        const { default: RealtimeKitClient } = await import('@cloudflare/realtimekit')
        const canProduce = join.role === 'presenter'
        meeting = await RealtimeKitClient.init({
          authToken: join.authToken,
          defaults: {
            audio: canProduce && devices.audio,
            video: canProduce && devices.video,
            plugins: room.whiteboard
              ? [
                  {
                    id: WHITEBOARD_PLUGIN_ID,
                    name: 'Whiteboard',
                    icon: BOARD_ICON,
                    permissions: { canActivate: canProduce, canDeactivate: canProduce },
                    component: createWhiteboardFrame(join.authToken),
                  },
                ]
              : [],
          },
        })
        await meeting.join()
        // Presenters always stand on the stage
        if (canProduce && meeting.stage.status !== 'ON_STAGE') {
          await meeting.stage.join().catch((): undefined => undefined)
        }
      }
      meetingRef.current = meeting
      setPhase({ kind: 'room', meeting })
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'not_started') return setPhase({ kind: 'waiting' })
        if (err.code === 'ended') return setPhase({ kind: 'out', reason: 'ended' })
        if (err.code === 'removed')
          return setPhase({
            kind: 'blocked',
            heading: 'You were removed from this class',
            body: 'Your teacher removed you from the live room. Talk to your teacher if you think this was a mistake.',
          })
        if (err.code === 'cancelled')
          return setPhase({
            kind: 'blocked',
            heading: 'This class was cancelled',
            body: 'Your teacher cancelled this class.',
          })
        if (err.code === 'draft')
          return setPhase({
            kind: 'blocked',
            heading: 'This class is still a draft',
            body: 'Schedule the class from its page first, then start it here.',
          })
        if (err.code === 'realtime_not_configured' || err.status === 503)
          return setPhase({
            kind: 'blocked',
            heading: 'Live classes are not set up yet',
            body: presenter
              ? 'The video service (Cloudflare RealtimeKit) has no app id or API token yet. Ask the admin to add them.'
              : 'The video service is not ready yet. Please tell your teacher.',
          })
        if (err.status === 403 || err.status === 401)
          return setPhase({
            kind: 'blocked',
            heading: 'This room is closed to you',
            body: err.message,
          })
      }
      setPhase({ kind: 'error', message: errorText(err) })
    }
  }, [devices, me.name, mock, presenter, role, room.id, room.whiteboard, status])

  // Waiting screen: ask again every 15 s (only while the tab is visible)
  const connectRef = useRef(connect)
  useEffect(() => {
    connectRef.current = connect
  }, [connect])
  useEffect(() => {
    if (phase.kind !== 'waiting') return
    const tick = () => {
      if (document.visibilityState === 'visible') void connectRef.current()
    }
    const timer = window.setInterval(tick, WAIT_POLL_MS)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [phase.kind])

  // Leave the meeting when the page goes away
  useEffect(
    () => () => {
      void meetingRef.current?.leave().catch((): undefined => undefined)
    },
    [],
  )

  const onExit = useCallback((reason: EndReason) => {
    meetingRef.current = null
    setPhase({ kind: 'out', reason })
  }, [])

  if (phase.kind === 'room') {
    return <Room meeting={phase.meeting} room={room} role={role} mock={mock} onExit={onExit} />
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
  let body = 'You join with your microphone and camera off. Raise your hand to ask to speak.'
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
    body = 'The class opens when your teacher starts it. You can wait here.'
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
