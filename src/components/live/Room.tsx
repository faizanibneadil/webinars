'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useServerActions } from '@/components/actions/ServerActionsProvider'
import { unwrap } from '@/lib/actionResult'

import { ChatPanel } from './ChatPanel'
import { ControlBar } from './ControlBar'
import { DevicesPanel } from './DeviceSettings'
import { EndDialog } from './EndDialog'
import { IconSound } from './icons'
import type { EndReason } from './LiveRoom'
import { PeoplePanel, RequestsPanel } from './PeoplePanel'
import type { Person } from './people'
import { ConnectionBanner, RoomHeader } from './RoomHeader'
import { type Panel, RoomPanel } from './RoomPanel'
import { tuneSenders } from './media'
import { playRoomAudio, RoomAudio } from './RoomAudio'
import { errorText } from './roomUtils'
import { openedByStudent, Stage } from './Stage'
import { Toasts, useToasts } from './Toasts'
import type { RoomClass, RoomRole, StageAllowance } from './types'
import { MSG_CLASS_ENDED, MSG_STAGE_ALLOW } from './types'
import {
  type Meeting,
  MeetingProvider,
  presenterPeerIds,
  useBoard,
  useChatOpen,
  useMeetingEvent,
  useSelf,
} from './useMeeting'
import { useRoomEvents } from './useRoomEvents'
import { TeacherEnforcer, useStageAllowance } from './useStageAllowance'
import { useAdmission, WaitingBanner, WaitingSection } from './WaitingRoom'

type RoomProps = {
  meeting: Meeting
  room: RoomClass
  role: RoomRole
  mock: boolean
  onExit: (reason: EndReason) => void
  /** A note to show once the room opens (e.g. "Reconnected" after an automatic rejoin) */
  notice?: string | null
}

/**
 * The live room. The meeting goes into context: each part of the room subscribes only to the
 * slice of the meeting it shows (see useMeeting.ts), so a chat message, a speaker change or a
 * student joining re-renders only what changed, never the whole room.
 */
export function Room(props: RoomProps) {
  return (
    <MeetingProvider value={props.meeting}>
      <RoomInner {...props} />
    </MeetingProvider>
  )
}

function RoomInner({ meeting, room, role, mock, onExit, notice }: RoomProps) {
  const presenter = role === 'presenter'
  const { live: liveActions } = useServerActions()
  // Teachers on desktop start with the People panel; students start with it closed
  const [panel, setPanelState] = useState<Panel | null>(() =>
    presenter && typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
      ? 'people'
      : null,
  )
  const { toasts, toast } = useToasts()
  const [needsSound, setNeedsSound] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmEnd, setConfirmEnd] = useState(false)
  const endedRef = useRef(false)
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

  const noticeShown = useRef(false)
  useEffect(() => {
    if (!notice || noticeShown.current) return
    noticeShown.current = true
    toast(notice)
  }, [notice, toast])

  const setPanel = useCallback(
    (next: Panel | null | ((cur: Panel | null) => Panel | null)) => setPanelState(next),
    [],
  )
  useChatOpen(meeting, panel === 'chat')

  const me = useSelf(meeting)
  const board = useBoard(meeting, room.whiteboard)
  const myStage = me.stage

  /* ---------- events ---------- */

  useRoomEvents({ meeting, presenter, onExit, toast, endedRef, setNeedsSound })
  const { allowance, allowances, allowancesRef, setAllowances, requestedAtRef, leavingRef } =
    useStageAllowance({ meeting, presenter, toast, endedRef, myStage })
  // Teachers: students waiting to be let in
  const admission = useAdmission({ meeting, presenter, roomId: room.id, toast })

  // Only teachers open the board. If a student opened it anyway (browser console), the lead
  // teacher closes it again for everyone; students never show it (Stage).
  useEffect(() => {
    if (!presenter || !board.active || !openedByStudent(meeting, board.enabledBy)) return
    const lead = [meeting.self.id, ...presenterPeerIds(meeting)].sort()[0] === meeting.self.id
    if (lead) void board.plugin?.deactivate().catch((): undefined => undefined)
  }, [board, meeting, presenter])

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
      const plugin = board.plugin
      if (!plugin) return
      if (plugin.active) await plugin.deactivate()
      else await plugin.activate()
    })
  const toggleRecording = () =>
    run('rec', async () => {
      const recState = String(meeting.recording?.recordingState ?? 'IDLE')
      const action = recState === 'IDLE' ? 'start' : 'stop'
      if (mock) {
        if (action === 'start') await meeting.recording.start()
        else await meeting.recording.stop()
        return
      }
      await unwrap(liveActions.setRecording(room.id, action))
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
      // Sent to the student (who acts on it) and the other teachers (who keep their list in
      // step) only, not to the whole class
      await meeting.participants
        .broadcastMessage(
          MSG_STAGE_ALLOW,
          { userId: who.userId, ...a },
          { participantIds: [who.peerId, ...presenterPeerIds(meeting)] },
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
  /** Presenter: remove a student from the class. The server keeps them out until let back in. */
  const removeFromClass = (p: Person) =>
    run(`remove-${p.peerId}`, async () => {
      if (!mock) {
        if (!p.appUserId) throw new Error('Could not identify this student. Try again.')
        await unwrap(liveActions.setStudentRemoval(room.id, p.appUserId))
      }
      // Not let back in automatically if they come back to the waiting room
      admission.forget({ appUserId: p.appUserId, userId: p.userId })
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
      if (!mock) await unwrap(liveActions.end(room.id))
      endedRef.current = true
      await meeting.participants
        .broadcastMessage(MSG_CLASS_ENDED, { at: Date.now() })
        .catch((): undefined => undefined)
      // No kickAll here: the server's /end closes the meeting, which removes everyone
      await meeting.leave().catch((): undefined => undefined)
      onExit('ended')
    })

  /* ---------- sound and sending ---------- */

  const soundBlocked = useCallback(() => setNeedsSound(true), [])
  // Runs inside a click: starts every class audio element, keeps the banner if still blocked
  const enableSound = useCallback(() => {
    void playRoomAudio(roomRef.current).then((ok) => setNeedsSound(!ok))
  }, [])
  // While sound is blocked, any click or key press in the page turns it on
  useEffect(() => {
    if (!needsSound) return
    const opts = { capture: true }
    document.addEventListener('pointerdown', enableSound, opts)
    // iOS Safari only treats click/touchend as a gesture that may start playback
    document.addEventListener('click', enableSound, opts)
    document.addEventListener('keydown', enableSound, opts)
    return () => {
      document.removeEventListener('pointerdown', enableSound, opts)
      document.removeEventListener('click', enableSound, opts)
      document.removeEventListener('keydown', enableSound, opts)
    }
  }, [enableSound, needsSound])

  // Priorities for what you send (mic first, a shared screen sharp): after each media change,
  // and once more shortly after (the SDK may still be creating the sender)
  const tune = useCallback((): void => {
    void tuneSenders(meeting)
    window.setTimeout((): void => void tuneSenders(meeting), 1500)
  }, [meeting])
  useMeetingEvent(meeting.self, 'audioUpdate', tune)
  useMeetingEvent(meeting.self, 'videoUpdate', tune)
  useMeetingEvent(meeting.self, 'screenShareUpdate', tune)
  useMeetingEvent(meeting.self, 'roomJoined', tune)
  useEffect((): void => tune(), [tune])

  /* ---------- render ---------- */

  const panelTabs = useMemo(() => {
    const tabs: { id: Panel; label: string }[] = [{ id: 'people', label: 'People' }]
    if (presenter) tabs.push({ id: 'requests', label: 'Hands' })
    if (room.chat) tabs.push({ id: 'chat', label: 'Chat' })
    tabs.push({ id: 'devices', label: 'Devices' })
    return tabs
  }, [presenter, room.chat])

  const togglePanel = useCallback(
    (id: Panel) => setPanel((cur) => (cur === id ? null : id)),
    [setPanel],
  )
  const closePanel = useCallback(() => setPanel(null), [setPanel])
  const canMic = presenter || (me.onStage && allowance.audio)
  const canCam = presenter || (me.onStage && allowance.video)

  return (
    <div ref={roomRef} className={`room${panel ? ' has-panel' : ''}`}>
      <RoomHeader title={room.title} presenter={presenter} />

      {presenter && panel !== 'people' ? (
        <WaitingBanner count={admission.waiting.length} onOpen={() => setPanel('people')} />
      ) : null}
      <ConnectionBanner />
      {needsSound ? (
        <button type="button" className="room-banner room-banner-action" onClick={enableSound}>
          <IconSound /> Your browser blocked the class sound. Tap here to turn it on
        </button>
      ) : null}
      <RoomAudio onBlocked={soundBlocked} />

      <main className="room-main">
        <Stage presenter={presenter} whiteboard={room.whiteboard} />
      </main>
      {presenter ? <TeacherEnforcer allowances={allowances} allowancesRef={allowancesRef} /> : null}

      {panel ? (
        <RoomPanel
          panel={panel}
          tabs={panelTabs}
          presenter={presenter}
          onSelect={setPanel}
          onClose={closePanel}
        >
          {panel === 'people' ? (
            <PeoplePanel
              presenter={presenter}
              waiting={presenter ? <WaitingSection admission={admission} /> : null}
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
            <RequestsPanel busy={busy} onAllow={allow} onDecline={decline} />
          ) : null}
          {panel === 'chat' && room.chat ? <ChatPanel selfUserId={me.userId} /> : null}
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
        waiting={admission.waiting.length}
        hasBoard={Boolean(board.plugin)}
        boardActive={board.active}
        myStage={myStage}
        panel={panel}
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
