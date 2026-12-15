'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { IconBoard, IconHand } from '@/components/ui/icons'
import { api } from '@/lib/api'

import {
  IconCam,
  IconCamOff,
  IconChat,
  IconClose,
  IconLeave,
  IconMic,
  IconMicOff,
  IconPeople,
  IconRec,
  IconScreen,
  IconSettings,
  IconSound,
} from './icons'
import type { EndReason } from './LiveRoom'
import { ChatPanel, DevicesPanel, PeoplePanel, RequestsPanel } from './panels'
import { readPeople, type Person } from './people'
import { Stage } from './Stage'
import type { RoomClass, RoomRole, StageAllowance } from './types'
import { DEFAULT_ALLOWANCE, MSG_CLASS_ENDED, MSG_STAGE_ALLOW, WHITEBOARD_PLUGIN_ID } from './types'
import { type Meeting, useMeetingEvent, useMeetingTick } from './useMeeting'

type Panel = 'people' | 'requests' | 'chat' | 'devices'
type Toast = { id: number; text: string; tone: 'info' | 'error' }

const deviceErrorText = (kind: string, message: string) => {
  const what =
    kind === 'audio' ? 'microphone' : kind === 'screenshare' ? 'screen sharing' : 'camera'
  if (message === 'DENIED' || message === 'SYSTEM_DENIED')
    return `Your browser blocked the ${what}. Allow it in the address bar settings, then try again.`
  if (message === 'COULD_NOT_START')
    return `Could not start the ${what}. Another app may be using it.`
  if (message === 'NO_DEVICES_AVAILABLE') return `No ${what} found on this device.`
  return `There was a problem with the ${what}.`
}

const errorText = (err: unknown) =>
  err instanceof Error && err.message ? err.message : 'Something went wrong. Please try again.'

const elapsed = (from: Date | undefined, now: number) => {
  if (!from) return null
  const s = Math.max(0, Math.floor((now - new Date(from).getTime()) / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

export function Room({
  meeting,
  room,
  role,
  mock,
  onExit,
}: {
  meeting: Meeting
  room: RoomClass
  role: RoomRole
  mock: boolean
  onExit: (reason: EndReason) => void
}) {
  useMeetingTick(meeting)
  const presenter = role === 'presenter'
  // Desktop opens the side panel by default
  const [panel, setPanelState] = useState<Panel | null>(() =>
    typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
      ? 'people'
      : null,
  )
  const [toasts, setToasts] = useState<Toast[]>([])
  const [allowance, setAllowance] = useState<StageAllowance>(DEFAULT_ALLOWANCE)
  const [allowances, setAllowances] = useState<Record<string, StageAllowance>>({})
  const [needsSound, setNeedsSound] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [unread, setUnread] = useState(0)
  const [speaker, setSpeaker] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const endedRef = useRef(false)
  const leavingRef = useRef(false)
  const toastId = useRef(0)
  const panelRef = useRef<Panel | null>(panel)
  const onStageRef = useRef(false)

  const setPanel = useCallback((next: Panel | null | ((cur: Panel | null) => Panel | null)) => {
    setPanelState((cur) => {
      const value = typeof next === 'function' ? next(cur) : next
      panelRef.current = value
      if (value === 'chat') setUnread(0)
      return value
    })
  }, [])

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const id = ++toastId.current
    setToasts((list) => [...list.slice(-2), { id, text, tone }])
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 6000)
  }, [])

  const people = readPeople(meeting)
  const me = people[0]
  // Teachers first on the stage, then students
  const stagePeople = people
    .filter((p) => p.onStage)
    .sort((a, b) => Number(b.presenter) - Number(a.presenter))
  const requests = presenter ? safeRequests(meeting) : []
  const recState = String(meeting.recording?.recordingState ?? 'IDLE')
  const recording = recState === 'RECORDING' || recState === 'STOPPING'
  const socket = String(meeting.meta?.socketState?.state ?? 'connected')
  const board = room.whiteboard
    ? meeting.plugins?.all
        ?.toArray()
        .find((p) => p.id === WHITEBOARD_PLUGIN_ID || p.id.endsWith(`:${WHITEBOARD_PLUGIN_ID}`))
    : undefined
  const boardActive = Boolean(board?.active)
  const myStage = String(meeting.stage?.status ?? me.stage)

  /* ---------- events ---------- */

  useMeetingEvent(
    meeting.self,
    'roomLeft',
    useCallback(
      ({ state }: { state: string }) => {
        if (state === 'stageLeft') return
        if (endedRef.current || state === 'ended') return onExit('ended')
        if (state === 'kicked') return onExit('removed')
        if (state === 'disconnected' || state === 'failed') return onExit('disconnected')
        onExit('left')
      },
      [onExit],
    ),
  )

  useMeetingEvent(
    meeting.self,
    'mediaPermissionError',
    useCallback(
      ({ kind, message }: { kind: string; message: string }) =>
        toast(deviceErrorText(kind, message), 'error'),
      [toast],
    ),
  )

  useMeetingEvent(
    meeting.self,
    'autoplayError',
    useCallback(() => setNeedsSound(true), []),
  )

  useMeetingEvent(
    meeting.participants,
    'activeSpeaker',
    useCallback(({ peerId }: { peerId: string }) => setSpeaker(peerId), []),
  )

  useMeetingEvent(
    meeting.participants,
    'broadcastedMessage',
    useCallback(
      ({ type, payload }: { type: string; payload: Record<string, unknown> }) => {
        if (type === MSG_CLASS_ENDED) {
          endedRef.current = true
          return
        }
        if (type === MSG_STAGE_ALLOW && !presenter && payload.userId === meeting.self.userId) {
          setAllowance({ audio: payload.audio === true, video: payload.video === true })
        }
      },
      [meeting, presenter],
    ),
  )

  useMeetingEvent(
    meeting.stage,
    'stageStatusUpdate',
    useCallback(
      (status: string) => {
        if (presenter) return
        // The teacher said yes: step onto the stage
        if (status === 'ACCEPTED_TO_JOIN_STAGE') {
          meeting.stage.join().catch((err: unknown) => toast(errorText(err), 'error'))
        }
        if (status === 'OFF_STAGE' && leavingRef.current === false && onStageRef.current) {
          toast('You are back in the audience.')
        }
        leavingRef.current = false
      },
      [meeting, presenter, toast],
    ),
  )

  useMeetingEvent(
    meeting.stage,
    'stageRequestRejected',
    useCallback(() => toast('Your teacher did not take your question this time.'), [toast]),
  )

  useMeetingEvent(
    meeting.stage,
    'newStageRequest',
    useCallback(() => {
      if (presenter) toast('A student raised their hand.')
    }, [presenter, toast]),
  )

  useMeetingEvent(
    meeting.chat,
    'chatUpdate',
    useCallback(() => {
      if (panelRef.current !== 'chat') setUnread((n) => n + 1)
    }, []),
  )

  // A student on stage: turn on what the teacher allowed, and keep the rest off
  const prevOnStage = useRef(false)
  useEffect(() => {
    if (presenter) return
    const onStage = myStage === 'ON_STAGE'
    if (onStage && !prevOnStage.current) {
      toast(
        `You are on stage. ${
          allowance.audio && allowance.video
            ? 'Your mic and camera are allowed.'
            : allowance.video
              ? 'Your camera is allowed.'
              : 'Your mic is allowed.'
        }`,
      )
      if (allowance.audio) meeting.self.enableAudio().catch((): undefined => undefined)
      if (allowance.video) meeting.self.enableVideo().catch((): undefined => undefined)
    }
    if (onStage) {
      if (!allowance.audio && meeting.self.audioEnabled) void meeting.self.disableAudio()
      if (!allowance.video && meeting.self.videoEnabled) void meeting.self.disableVideo()
    }
    if (!onStage && prevOnStage.current) setAllowance(DEFAULT_ALLOWANCE)
    prevOnStage.current = onStage
    onStageRef.current = onStage
  }, [allowance, meeting, myStage, presenter, toast])

  /* ---------- actions ---------- */

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key)
    try {
      await fn()
    } catch (err) {
      toast(errorText(err), 'error')
    } finally {
      setBusy(null)
    }
  }

  const toggleMic = () =>
    run('mic', () => (me.audio ? meeting.self.disableAudio() : meeting.self.enableAudio()))
  const toggleCam = () =>
    run('cam', () => (me.video ? meeting.self.disableVideo() : meeting.self.enableVideo()))
  const toggleScreen = () =>
    run('screen', () =>
      me.screen ? meeting.self.disableScreenShare() : meeting.self.enableScreenShare(),
    )
  const toggleBoard = () =>
    run('board', async () => {
      if (!board) return
      if (board.active) await board.deactivate()
      else await board.activate()
    })
  const toggleRecording = () =>
    run('rec', async () => {
      const action = recording || recState === 'STARTING' ? 'stop' : 'start'
      if (mock) {
        if (action === 'start') await meeting.recording.start()
        else await meeting.recording.stop()
        return
      }
      await api(`/webinars/${room.id}/recording`, { method: 'POST', body: { action } })
      toast(action === 'start' ? 'Recording is starting.' : 'Recording stopped.')
    })

  const raiseHand = () => run('hand', () => meeting.stage.requestAccess())
  const lowerHand = () => run('hand', () => meeting.stage.cancelRequestAccess())
  const leaveStage = () =>
    run('hand', async () => {
      leavingRef.current = true
      await meeting.stage.leave()
    })

  /** Presenter: allow a student on stage with mic, camera or both. */
  const allow = (who: { userId: string; peerId: string }, a: StageAllowance) =>
    run(`allow-${who.userId}`, async () => {
      setAllowances((m) => ({ ...m, [who.userId]: a }))
      await meeting.participants
        .broadcastMessage(
          MSG_STAGE_ALLOW,
          { userId: who.userId, ...a },
          {
            participantIds: [who.peerId],
          },
        )
        .catch((): undefined => undefined)
      const p = meeting.participants.joined.get(who.peerId)
      if (p && String(p.stageStatus) === 'ON_STAGE') {
        // Already on stage: only the allowance changes; turn off what is no longer allowed
        if (!a.audio && p.audioEnabled) await p.disableAudio()
        if (!a.video && p.videoEnabled) await p.disableVideo()
        return
      }
      await meeting.stage.grantAccess([who.userId])
    })
  const decline = (userId: string) =>
    run(`allow-${userId}`, () => meeting.stage.denyAccess([userId]))
  const removeFromStage = (p: Person) =>
    run(`stage-${p.userId}`, () => meeting.stage.kick([p.userId]))
  const muteMic = (p: Person) => run(`mute-${p.peerId}`, async () => p.remote?.disableAudio())
  const stopCam = (p: Person) => run(`cam-${p.peerId}`, async () => p.remote?.disableVideo())

  const leave = () =>
    run('leave', async () => {
      await meeting.leave()
      onExit('left')
    })

  const endClass = () =>
    run('end', async () => {
      if (!mock) await api(`/webinars/${room.id}/end`, { method: 'POST' })
      endedRef.current = true
      await meeting.participants
        .broadcastMessage(MSG_CLASS_ENDED, { at: Date.now() })
        .catch((): undefined => undefined)
      await meeting.participants.kickAll().catch((): undefined => undefined)
      await meeting.leave().catch((): undefined => undefined)
      onExit('ended')
    })

  const enableSound = () => {
    setNeedsSound(false)
    void meeting.self.playAudio?.().catch((): undefined => undefined)
  }

  /* ---------- render ---------- */

  const timer = elapsed(meeting.meta?.meetingStartedTimestamp, now)
  const viewers = people.filter((p) => !p.presenter).length
  const panelTabs = useMemo(() => {
    const tabs: { id: Panel; label: string }[] = [{ id: 'people', label: 'People' }]
    if (presenter) tabs.push({ id: 'requests', label: 'Hands' })
    if (room.chat) tabs.push({ id: 'chat', label: 'Chat' })
    tabs.push({ id: 'devices', label: 'Devices' })
    return tabs
  }, [presenter, room.chat])

  const togglePanel = (id: Panel) => setPanel((cur) => (cur === id ? null : id))
  const canMic = presenter || (me.onStage && allowance.audio)
  const canCam = presenter || (me.onStage && allowance.video)

  return (
    <div className={`room${panel ? ' has-panel' : ''}`}>
      <header className="room-top">
        <div className="room-title">
          <h1>{room.title}</h1>
          <p>
            {timer ? <span>{timer}</span> : null}
            <span>
              {people.length} in class{presenter ? ` · ${viewers} students` : ''}
            </span>
          </p>
        </div>
        <div className="room-status" aria-live="polite">
          {recState !== 'IDLE' ? (
            <span className={`room-rec${recording ? ' is-on' : ''}`}>
              <IconRec width={18} height={18} />
              {recState === 'STARTING'
                ? 'Starting recording'
                : recState === 'STOPPING'
                  ? 'Stopping'
                  : 'Recording'}
            </span>
          ) : null}
          {socket !== 'connected' ? (
            <span className="room-conn">
              {socket === 'failed' ? 'Connection lost' : 'Reconnecting…'}
            </span>
          ) : null}
        </div>
      </header>

      {socket === 'reconnecting' || socket === 'disconnected' ? (
        <div className="room-banner" role="status">
          Your connection dropped. Reconnecting you to the class…
        </div>
      ) : null}
      {needsSound ? (
        <button type="button" className="room-banner room-banner-action" onClick={enableSound}>
          <IconSound /> Tap to turn on class sound
        </button>
      ) : null}

      <main className="room-main">
        <Stage
          people={stagePeople}
          speaker={speaker}
          board={boardActive ? (board?.component as HTMLElement | undefined) : undefined}
          presenter={presenter}
        />
      </main>

      {panel ? (
        <aside className="room-panel" aria-label="Class panel">
          <div className="room-panel-head">
            <div className="room-tabs" role="tablist">
              {panelTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={panel === t.id}
                  className={panel === t.id ? 'is-active' : undefined}
                  onClick={() => setPanel(t.id)}
                >
                  {t.label}
                  {t.id === 'requests' && requests.length ? (
                    <span className="room-count">{requests.length}</span>
                  ) : null}
                  {t.id === 'chat' && unread && panel !== 'chat' ? (
                    <span className="room-count">{unread}</span>
                  ) : null}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="room-icon-btn"
              aria-label="Close panel"
              onClick={() => setPanel(null)}
            >
              <IconClose />
            </button>
          </div>
          <div className="room-panel-body">
            {panel === 'people' ? (
              <PeoplePanel
                people={people}
                presenter={presenter}
                allowances={allowances}
                busy={busy}
                onAllow={allow}
                onDecline={decline}
                onRemoveFromStage={removeFromStage}
                onMute={muteMic}
                onStopCam={stopCam}
              />
            ) : null}
            {panel === 'requests' && presenter ? (
              <RequestsPanel requests={requests} busy={busy} onAllow={allow} onDecline={decline} />
            ) : null}
            {panel === 'chat' && room.chat ? (
              <ChatPanel meeting={meeting} selfUserId={me.userId} />
            ) : null}
            {panel === 'devices' ? (
              <DevicesPanel meeting={meeting} canProduce={canMic || canCam} />
            ) : null}
          </div>
        </aside>
      ) : null}

      <nav className="room-controls" aria-label="Class controls">
        <div className="room-controls-group">
          {canMic ? (
            <Control
              label={me.audio ? 'Mute' : 'Unmute'}
              on={me.audio}
              onClick={toggleMic}
              disabled={busy === 'mic'}
            >
              {me.audio ? <IconMic /> : <IconMicOff />}
            </Control>
          ) : null}
          {canCam ? (
            <Control
              label={me.video ? 'Stop camera' : 'Start camera'}
              on={me.video}
              onClick={toggleCam}
              disabled={busy === 'cam'}
            >
              {me.video ? <IconCam /> : <IconCamOff />}
            </Control>
          ) : null}
          {presenter ? (
            <Control
              label={me.screen ? 'Stop sharing' : 'Share screen'}
              on={me.screen}
              onClick={toggleScreen}
              disabled={busy === 'screen'}
              className="hide-sm-share"
            >
              <IconScreen />
            </Control>
          ) : null}
          {presenter && board ? (
            <Control
              label={boardActive ? 'Close board' : 'Whiteboard'}
              on={boardActive}
              onClick={toggleBoard}
              disabled={busy === 'board'}
            >
              <IconBoard width={22} height={22} />
            </Control>
          ) : null}
          {presenter ? (
            <Control
              label={recording || recState === 'STARTING' ? 'Stop recording' : 'Record'}
              on={recording}
              tone={recording ? 'rec' : undefined}
              onClick={toggleRecording}
              disabled={busy === 'rec' || recState === 'STOPPING'}
            >
              <IconRec />
            </Control>
          ) : null}
          {!presenter ? (
            myStage === 'ON_STAGE' ? (
              <Control label="Leave stage" onClick={leaveStage} disabled={busy === 'hand'}>
                <IconHand width={22} height={22} />
              </Control>
            ) : myStage === 'REQUESTED_TO_JOIN_STAGE' || myStage === 'ACCEPTED_TO_JOIN_STAGE' ? (
              <Control
                label="Lower hand"
                on
                tone="hand"
                onClick={lowerHand}
                disabled={busy === 'hand'}
              >
                <IconHand width={22} height={22} />
              </Control>
            ) : (
              <Control label="Raise hand" onClick={raiseHand} disabled={busy === 'hand'}>
                <IconHand width={22} height={22} />
              </Control>
            )
          ) : null}
        </div>
        <div className="room-controls-group">
          <Control
            label="People"
            on={panel === 'people'}
            onClick={() => togglePanel('people')}
            badge={presenter ? requests.length : 0}
          >
            <IconPeople />
          </Control>
          {room.chat ? (
            <Control
              label="Chat"
              on={panel === 'chat'}
              onClick={() => togglePanel('chat')}
              badge={panel === 'chat' ? 0 : unread}
            >
              <IconChat />
            </Control>
          ) : null}
          <Control
            label="Devices"
            on={panel === 'devices'}
            onClick={() => togglePanel('devices')}
            className="hide-sm"
          >
            <IconSettings />
          </Control>
        </div>
        <div className="room-controls-group">
          <Control label="Leave" tone="leave" onClick={leave} disabled={busy === 'leave'}>
            <IconLeave />
          </Control>
          {presenter ? (
            <button
              type="button"
              className="room-end"
              onClick={() => setConfirmEnd(true)}
              disabled={busy === 'end'}
            >
              End class
            </button>
          ) : null}
        </div>
      </nav>

      {confirmEnd ? (
        <div className="room-dialog" role="dialog" aria-modal="true" aria-labelledby="end-title">
          <div className="room-dialog-card">
            <h2 id="end-title">End the class for everyone?</h2>
            <p>
              Students leave the room, recording stops and the class is marked as ended. You can
              open it again later from the class page.
            </p>
            <div className="room-dialog-actions">
              <button
                type="button"
                className="btn btn-ghost-dark"
                onClick={() => setConfirmEnd(false)}
              >
                Keep teaching
              </button>
              <button
                type="button"
                className="room-end"
                disabled={busy === 'end'}
                onClick={() => {
                  setConfirmEnd(false)
                  void endClass()
                }}
              >
                {busy === 'end' ? 'Ending…' : 'End class'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="room-toasts" aria-live="polite">
        {toasts.map((t) => (
          <p key={t.id} className={`room-toast${t.tone === 'error' ? ' is-error' : ''}`}>
            {t.text}
          </p>
        ))}
      </div>
    </div>
  )
}

function safeRequests(meeting: Meeting) {
  try {
    return meeting.stage.getAccessRequests()?.stageRequests ?? []
  } catch {
    return []
  }
}

function Control({
  label,
  on = false,
  tone,
  onClick,
  disabled,
  badge = 0,
  className,
  children,
}: {
  label: string
  on?: boolean
  tone?: 'rec' | 'leave' | 'hand'
  onClick: () => void
  disabled?: boolean
  badge?: number
  className?: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      className={`room-ctl${on ? ' is-on' : ''}${tone ? ` is-${tone}` : ''}${className ? ` ${className}` : ''}`}
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
      <span className="room-ctl-label">{label}</span>
      {badge ? <span className="room-count">{badge}</span> : null}
    </button>
  )
}
