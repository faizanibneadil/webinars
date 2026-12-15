'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { api } from '@/lib/api'

import { ChatPanel } from './ChatPanel'
import { ControlBar } from './ControlBar'
import { DevicesPanel } from './DeviceSettings'
import { EndDialog } from './EndDialog'
import { IconSound } from './icons'
import type { EndReason } from './LiveRoom'
import { PeoplePanel, RequestsPanel } from './PeoplePanel'
import { readPeople, type Person } from './people'
import { RoomHeader } from './RoomHeader'
import { type Panel, RoomPanel } from './RoomPanel'
import { elapsed, errorText, safeRequests } from './roomUtils'
import { Stage } from './Stage'
import { Toasts, useToasts } from './Toasts'
import type { RoomClass, RoomRole, StageAllowance } from './types'
import { MSG_CLASS_ENDED, MSG_STAGE_ALLOW, WHITEBOARD_PLUGIN_ID } from './types'
import { useMeetingTick, type Meeting } from './useMeeting'
import { useRoomEvents } from './useRoomEvents'
import { useStageAllowance } from './useStageAllowance'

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
  const { toasts, toast } = useToasts()
  const [needsSound, setNeedsSound] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [unread, setUnread] = useState(0)
  const [speaker, setSpeaker] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const endedRef = useRef(false)
  const panelRef = useRef<Panel | null>(panel)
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

  useRoomEvents({
    meeting,
    presenter,
    onExit,
    toast,
    endedRef,
    panelRef,
    setNeedsSound,
    setUnread,
    setSpeaker,
  })
  const { allowance, allowances, setAllowances, requestedAtRef, leavingRef } = useStageAllowance({
    meeting,
    presenter,
    toast,
    endedRef,
    people,
    me,
    myStage,
    tick,
  })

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
      <RoomHeader
        title={room.title}
        timer={timer}
        count={people.length}
        viewers={presenter ? viewers : null}
        recState={recState}
        socket={socket}
      />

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
        <RoomPanel
          panel={panel}
          tabs={panelTabs}
          hands={requests.length}
          unread={unread}
          onSelect={setPanel}
          onClose={() => setPanel(null)}
        >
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
        </RoomPanel>
      ) : null}

      <ControlBar
        ref={controlsRef}
        presenter={presenter}
        chat={room.chat}
        audio={me.audio}
        video={me.video}
        screen={me.screen}
        canMic={canMic}
        canCam={canCam}
        hasBoard={Boolean(board)}
        boardActive={boardActive}
        recState={recState}
        myStage={myStage}
        panel={panel}
        hands={requests.length}
        unread={unread}
        busy={busy}
        onToggleMic={toggleMic}
        onToggleCam={toggleCam}
        onToggleScreen={toggleScreen}
        onToggleBoard={toggleBoard}
        onToggleRecording={toggleRecording}
        onRaiseHand={raiseHand}
        onLowerHand={lowerHand}
        onLeaveStage={leaveStage}
        onTogglePanel={togglePanel}
        onLeave={leave}
        onEnd={() => setConfirmEnd(true)}
      />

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

      <Toasts toasts={toasts} />
    </div>
  )
}
