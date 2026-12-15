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
  IconStageDown,
} from './icons'
import type { EndReason } from './LiveRoom'
import { ChatPanel, DevicesPanel, PeoplePanel, RequestsPanel } from './panels'
import { readPeople, type Person } from './people'
import { Stage } from './Stage'
import type { RoomClass, RoomRole, StageAllowance } from './types'
import {
  DEFAULT_ALLOWANCE,
  MSG_ALLOW_STATE,
  MSG_ALLOW_SYNC,
  MSG_CLASS_ENDED,
  MSG_STAGE_ALLOW,
  WHITEBOARD_PLUGIN_ID,
  isPresenterPreset,
} from './types'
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

const sameAllowance = (a: StageAllowance, b: StageAllowance) =>
  a.audio === b.audio && a.video === b.video

const allowanceText = (a: StageAllowance) =>
  a.audio && a.video
    ? 'Your mic and camera are allowed.'
    : a.video
      ? 'Your camera is allowed.'
      : 'Your mic is allowed.'

const readAllowance = (v: unknown): StageAllowance | null => {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (typeof o.audio !== 'boolean' || typeof o.video !== 'boolean') return null
  if (!o.audio && !o.video) return null
  return { audio: o.audio, video: o.video }
}

/** Wait until check() is true or the time is up. */
const waitFor = async (check: () => boolean, ms: number) => {
  const until = Date.now() + ms
  while (!check() && Date.now() < until) await new Promise((r) => setTimeout(r, 100))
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
  const tick = useMeetingTick(meeting)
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
  const allowancesRef = useRef(allowances)
  useEffect(() => {
    allowancesRef.current = allowances
  }, [allowances])
  // Student: when the hand went up, and when the teacher's allowance last arrived
  const requestedAtRef = useRef(0)
  const allowanceAtRef = useRef(0)
  const roomRef = useRef<HTMLDivElement>(null)
  const controlsRef = useRef<HTMLElement>(null)

  // Phones and tablets: the panel sheet and toasts sit above the control bar, whose height
  // changes when its buttons wrap. Keep it in a CSS variable.
  useEffect(() => {
    const nav = controlsRef.current
    const root = roomRef.current
    if (!nav || !root || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() =>
      root.style.setProperty('--room-controls-h', `${Math.ceil(nav.offsetHeight)}px`),
    )
    ro.observe(nav)
    return () => ro.disconnect()
  }, [])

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
      [fromPresenter, meeting, presenter],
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

  const raiseHand = () =>
    run('hand', () => {
      requestedAtRef.current = Date.now()
      return meeting.stage.requestAccess()
    })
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
      // Sent to everyone: the student acts on it, other teachers keep their list in step
      await meeting.participants
        .broadcastMessage(MSG_STAGE_ALLOW, { userId: who.userId, ...a })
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
  /** Presenter: remove a student from the class. The server keeps them out until let back in. */
  const removeFromClass = (p: Person) =>
    run(`remove-${p.peerId}`, async () => {
      if (!mock) {
        if (!p.appUserId) throw new Error('Could not identify this student. Try again.')
        await api(`/webinars/${room.id}/remove-student`, {
          method: 'POST',
          body: { userId: p.appUserId },
        })
      }
      // The server already took them out; kick here too so it shows at once
      await p.remote?.kick().catch((): undefined => undefined)
      toast(`${p.name} was removed from the class. Let them back in from the class page.`)
    })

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
    <div ref={roomRef} className={`room${panel ? ' has-panel' : ''}`}>
      <header className="room-top">
        <div className="room-title">
          <h1 title={room.title}>{room.title}</h1>
          <p>
            {timer ? <span>{timer}</span> : null}
            <span>{people.length} in class</span>
            {presenter ? <span className="hide-sm-text">{viewers} students</span> : null}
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
                onRemoveFromClass={presenter ? removeFromClass : undefined}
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

      <nav ref={controlsRef} className="room-controls" aria-label="Class controls">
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
              <Control
                label="Leave stage"
                onClick={leaveStage}
                disabled={busy === 'hand'}
                className="keep-label"
              >
                <IconStageDown />
              </Control>
            ) : myStage === 'REQUESTED_TO_JOIN_STAGE' || myStage === 'ACCEPTED_TO_JOIN_STAGE' ? (
              <Control
                label="Lower hand"
                on
                tone="hand"
                onClick={lowerHand}
                disabled={busy === 'hand'}
                className="keep-label"
              >
                <IconHand width={22} height={22} />
              </Control>
            ) : (
              <Control
                label="Raise hand"
                onClick={raiseHand}
                disabled={busy === 'hand'}
                className="keep-label"
              >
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
        <EndDialog
          busy={busy === 'end'}
          onCancel={() => setConfirmEnd(false)}
          onConfirm={() => {
            setConfirmEnd(false)
            void endClass()
          }}
        />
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

/** "End class" confirmation: focus moves in, Escape closes, Tab stays inside. */
function EndDialog({
  busy,
  onCancel,
  onConfirm,
}: {
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const cardRef = useRef<HTMLDivElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    cancelRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCancel()
        return
      }
      if (e.key !== 'Tab' || !cardRef.current) return
      const items = [...cardRef.current.querySelectorAll<HTMLElement>('button:not(:disabled)')]
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      back?.focus?.()
    }
  }, [onCancel])
  return (
    <div
      className="room-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="end-title"
      aria-describedby="end-desc"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel()
      }}
    >
      <div className="room-dialog-card" ref={cardRef}>
        <h2 id="end-title">End the class for everyone?</h2>
        <p id="end-desc">
          Students leave the room, recording stops and the class is marked as ended. You can open it
          again later from the class page.
        </p>
        <div className="room-dialog-actions">
          <button ref={cancelRef} type="button" className="btn btn-ghost-dark" onClick={onCancel}>
            Keep teaching
          </button>
          <button type="button" className="room-end" disabled={busy} onClick={onConfirm}>
            {busy ? 'Ending…' : 'End class'}
          </button>
        </div>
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
