'use client'

import React from 'react'

import { IconBoard, IconHand } from '@/components/ui/icons'

import {
  IconCam,
  IconCamOff,
  IconChat,
  IconLeave,
  IconMic,
  IconMicOff,
  IconPeople,
  IconRec,
  IconScreen,
  IconSettings,
  IconStageDown,
} from './icons'
import type { Panel } from './RoomPanel'
import { useChatUnread, useHands, useMeetingObject, useRecording } from './useMeeting'

export type ControlBarProps = {
  presenter: boolean
  chat: boolean
  /** What self is sending */
  audio: boolean
  video: boolean
  screen: boolean
  canMic: boolean
  canCam: boolean
  /** Teachers: students in the waiting room */
  waiting: number
  hasBoard: boolean
  boardActive: boolean
  /** The student's stage status */
  myStage: string
  panel: Panel | null
  busy: string | null
  onToggleMic: () => void
  onToggleCam: () => void
  onToggleScreen: () => void
  onToggleBoard: () => void
  onToggleRecording: () => void
  onRaiseHand: () => void
  onLowerHand: () => void
  onLeaveStage: () => void
  onTogglePanel: (id: Panel) => void
  onLeave: () => void
  onEnd: () => void
}

/** The bar at the bottom of the room. */
export const ControlBar = React.memo(
  React.forwardRef<HTMLElement, ControlBarProps>(function ControlBar(p, ref) {
    const meeting = useMeetingObject()
    // Badges and recording state come from their own subscriptions
    const recState = useRecording(meeting)
    const hands = useHands(meeting, p.presenter).length
    const recording = recState === 'RECORDING' || recState === 'STOPPING'
    return (
      <nav ref={ref} className="room-controls" aria-label="Class controls">
        <div className="room-controls-group">
          {p.canMic ? (
            <Control
              label={p.audio ? 'Mute' : 'Unmute'}
              on={p.audio}
              onClick={p.onToggleMic}
              disabled={p.busy === 'mic'}
            >
              {p.audio ? <IconMic /> : <IconMicOff />}
            </Control>
          ) : null}
          {p.canCam ? (
            <Control
              label={p.video ? 'Stop camera' : 'Start camera'}
              on={p.video}
              onClick={p.onToggleCam}
              disabled={p.busy === 'cam'}
            >
              {p.video ? <IconCam /> : <IconCamOff />}
            </Control>
          ) : null}
          {p.presenter ? (
            <Control
              label={p.screen ? 'Stop sharing' : 'Share screen'}
              on={p.screen}
              onClick={p.onToggleScreen}
              disabled={p.busy === 'screen'}
              className="hide-sm-share"
            >
              <IconScreen />
            </Control>
          ) : null}
          {p.presenter && p.hasBoard ? (
            <Control
              label={p.boardActive ? 'Close board' : 'Whiteboard'}
              on={p.boardActive}
              onClick={p.onToggleBoard}
              disabled={p.busy === 'board'}
            >
              <IconBoard width={22} height={22} />
            </Control>
          ) : null}
          {p.presenter ? (
            <Control
              label={recording || recState === 'STARTING' ? 'Stop recording' : 'Record'}
              on={recording}
              tone={recording ? 'rec' : undefined}
              onClick={p.onToggleRecording}
              disabled={p.busy === 'rec' || recState === 'STOPPING'}
            >
              <IconRec />
            </Control>
          ) : null}
          {!p.presenter ? (
            p.myStage === 'ON_STAGE' ? (
              <Control
                label="Leave stage"
                onClick={p.onLeaveStage}
                disabled={p.busy === 'hand'}
                className="keep-label"
              >
                <IconStageDown />
              </Control>
            ) : p.myStage === 'REQUESTED_TO_JOIN_STAGE' ||
              p.myStage === 'ACCEPTED_TO_JOIN_STAGE' ? (
              <Control
                label="Lower hand"
                on
                tone="hand"
                onClick={p.onLowerHand}
                disabled={p.busy === 'hand'}
                className="keep-label"
              >
                <IconHand width={22} height={22} />
              </Control>
            ) : (
              <Control
                label="Raise hand"
                onClick={p.onRaiseHand}
                disabled={p.busy === 'hand'}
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
            on={p.panel === 'people'}
            onClick={() => p.onTogglePanel('people')}
            badge={p.presenter ? hands + p.waiting : 0}
          >
            <IconPeople />
          </Control>
          {p.chat ? <ChatControl open={p.panel === 'chat'} onToggle={p.onTogglePanel} /> : null}
          <Control
            label="Devices"
            on={p.panel === 'devices'}
            onClick={() => p.onTogglePanel('devices')}
            className="hide-sm"
          >
            <IconSettings />
          </Control>
        </div>
        <div className="room-controls-group">
          <Control label="Leave" tone="leave" onClick={p.onLeave} disabled={p.busy === 'leave'}>
            <IconLeave />
          </Control>
          {p.presenter ? (
            <button
              type="button"
              className="room-end"
              onClick={p.onEnd}
              disabled={p.busy === 'end'}
            >
              End class
            </button>
          ) : null}
        </div>
      </nav>
    )
  }),
)

/** Chat button: owns the unread subscription so a chat message re-renders only this button */
const ChatControl = React.memo(function ChatControl({
  open,
  onToggle,
}: {
  open: boolean
  onToggle: (id: Panel) => void
}) {
  const unread = useChatUnread(useMeetingObject())
  return (
    <Control label="Chat" on={open} onClick={() => onToggle('chat')} badge={open ? 0 : unread}>
      <IconChat />
    </Control>
  )
})

export function Control({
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
