'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'

import { tuneSenders } from '../media'
import type { EndReason } from '../phases'
import { RoomAudio } from '../RoomAudio'
import { Stage } from '../Stage'
import { openedByStudent } from '../Stage/openedByStudent'
import type { RoomClass, RoomRole } from '../types'
import { useAdmission } from '../useAdmission'
import {
  type Meeting,
  MeetingProvider,
  presenterPeerIds,
  useBoard,
  useChatOpen,
  useMediaQuery,
  useMeetingEvent,
  useSelf,
} from '../useMeeting'
import { useRoomEvents } from '../useRoomEvents'
import { useStudentStage } from '../useStudentStage'
import { useStageState } from '../Stage/useStageState'
import { DesktopLayout } from './DesktopLayout'
import { EndClassDialog } from './EndClassDialog'
import { PanelContent } from './PanelContent'
import { type PanelId, panelsFor } from './panels'
import { PhoneLayout } from './PhoneLayout'
import { RoomBanners } from './RoomBanners'
import { StatusChip } from './StatusChip'
import { Toasts, useToasts } from './Toasts'
import { useClassSound } from './useClassSound'
import { useRoomActions } from './useRoomActions'
import { useShareYieldsToBoard } from './useShareYieldsToBoard'

type RoomProps = {
  meeting: Meeting
  room: RoomClass
  role: RoomRole
  mock: boolean
  onExit: (reason: EndReason) => void
  /** A note to show once the room opens (e.g. "Reconnected" after an automatic rejoin) */
  notice?: string | null
}

const LAPTOP = '(min-width: 1024px)'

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
  const laptop = useMediaQuery(LAPTOP)
  const panels = panelsFor({ presenter, chat: room.chat })
  // Laptop: teachers start with People open, students with nothing. Phone: a tab is always open.
  const [panel, setPanel] = useState<PanelId | null>(() =>
    presenter && typeof window !== 'undefined' && window.matchMedia(LAPTOP).matches
      ? 'people'
      : null,
  )
  const shownPanel: PanelId | null = laptop ? panel : (panel ?? panels[0])
  const { toasts, toast } = useToasts()
  const [confirmEnd, setConfirmEnd] = useState(false)
  const endedRef = useRef(false)
  const roomRef = useRef<HTMLDivElement>(null)
  const { needsSound, setNeedsSound, soundBlocked, enableSound } = useClassSound(roomRef)

  const noticeShown = useRef(false)
  useEffect(() => {
    if (!notice || noticeShown.current) return
    noticeShown.current = true
    toast(notice)
  }, [notice, toast])

  useChatOpen(meeting, shownPanel === 'chat')
  const me = useSelf(meeting)
  const board = useBoard(meeting, room.whiteboard)

  useRoomEvents({ meeting, presenter, onExit, toast, endedRef, setNeedsSound })
  const { leavingRef } = useStudentStage({ meeting, presenter, toast, endedRef, myStage: me.stage })
  const stageState = useStageState({ meeting, roomId: room.id, presenter, image: room.stageImage })
  // Teachers: students waiting to be let in
  const admission = useAdmission({ meeting, presenter, roomId: room.id, toast })
  const actions = useRoomActions({
    meeting,
    room,
    mock,
    me,
    board,
    toast,
    onExit,
    endedRef,
    leavingRef,
    admission,
  })

  useShareYieldsToBoard(meeting, presenter, board, me.screen)

  // Only teachers open the board. If a student opened it anyway (browser console), the lead
  // teacher closes it again for everyone; students never show it (Stage).
  useEffect(() => {
    if (!presenter || !board.active || !openedByStudent(meeting, board.enabledBy)) return
    const lead = [meeting.self.id, ...presenterPeerIds(meeting)].sort()[0] === meeting.self.id
    if (lead) void board.plugin?.deactivate().catch((): undefined => undefined)
  }, [board, meeting, presenter])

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

  const togglePanel = useCallback((id: PanelId) => setPanel((cur) => (cur === id ? null : id)), [])
  const closePanel = useCallback(() => setPanel(null), [])
  const openPeople = useCallback(() => setPanel('people'), [])
  // Students on stage only speak: no camera, ever
  const canMic = presenter || me.onStage
  const canCam = presenter
  const waiting = admission.waiting.length

  const stage = (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl bg-black/25 p-2 pt-11">
      <StatusChip title={room.title} />
      <RoomBanners
        waiting={presenter && shownPanel !== 'people' ? waiting : 0}
        onOpenPeople={openPeople}
        needsSound={needsSound}
        onEnableSound={enableSound}
      />
      <Stage
        presenter={presenter}
        whiteboard={room.whiteboard}
        hostId={room.hostId}
        bubbles={stageState.bubbles}
        topBubble={stageState.top}
        image={stageState.image}
        onMoveBubble={stageState.moveBubble}
      />
      <Toasts toasts={toasts} />
    </div>
  )
  const controls = {
    presenter,
    audio: me.audio,
    video: me.video,
    screen: me.screen,
    canMic,
    canCam,
    hasBoard: Boolean(board.plugin),
    boardActive: board.active,
    myStage: me.stage,
    busy: actions.busy,
    onToggleMic: actions.toggleMic,
    onToggleCam: actions.toggleCam,
    onToggleScreen: actions.toggleScreen,
    onToggleBoard: actions.toggleBoard,
    onToggleRecording: actions.toggleRecording,
    onRaiseHand: actions.raiseHand,
    onLowerHand: actions.lowerHand,
    onLeaveStage: actions.leaveStage,
    onLeave: actions.leave,
    onEnd: () => setConfirmEnd(true),
  }
  const body = shownPanel ? (
    <PanelContent
      id={shownPanel}
      meeting={meeting}
      presenter={presenter}
      selfUserId={me.userId}
      canMic={canMic}
      canCam={canCam}
      admission={admission}
      stageImage={
        presenter ? { roomId: room.id, url: stageState.image, onChange: stageState.setImage } : null
      }
      actions={actions}
    />
  ) : null
  const layout = { stage, controls, panels, presenter, waiting }

  return (
    <div ref={roomRef} className="contents">
      <RoomAudio onBlocked={soundBlocked} />
      {laptop ? (
        <DesktopLayout
          {...layout}
          panel={shownPanel}
          onTogglePanel={togglePanel}
          onClosePanel={closePanel}
        >
          {body}
        </DesktopLayout>
      ) : (
        <PhoneLayout {...layout} panel={shownPanel ?? panels[0]} onSelectPanel={setPanel}>
          {body}
        </PhoneLayout>
      )}
      <EndClassDialog
        open={confirmEnd}
        busy={actions.busy === 'end'}
        onOpenChange={setConfirmEnd}
        onConfirm={() => {
          setConfirmEnd(false)
          void actions.endClass()
        }}
      />
    </div>
  )
}
