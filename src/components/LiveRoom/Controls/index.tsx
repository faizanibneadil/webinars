'use client'

import {
  LogOut,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Presentation,
  Video,
  VideoOff,
} from 'lucide-react'
import React, { memo } from 'react'

import { TooltipProvider } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

import { ControlButton } from './ControlButton'
import { HandButton } from './HandButton'
import { RecordButton } from './RecordButton'
import { useCanShareScreen } from './useCanShareScreen'

export type RoomControlsProps = {
  presenter: boolean
  /** What you are sending */
  audio: boolean
  video: boolean
  screen: boolean
  canMic: boolean
  canCam: boolean
  hasBoard: boolean
  boardActive: boolean
  /** The student's stage status */
  myStage: string
  busy: string | null
  onToggleMic: () => void
  onToggleCam: () => void
  onToggleScreen: () => void
  onToggleBoard: () => void
  onToggleRecording: () => void
  onRaiseHand: () => void
  onLowerHand: () => void
  onLeaveStage: () => void
  onLeave: () => void
  onEnd: () => void
}

/**
 * The room's buttons. Laptop: a floating pill under the stage. Phone: a bar across the bottom
 * whose buttons share its width, so none drops out of view even at 320 px.
 */
export const RoomControls = memo(function RoomControls({
  variant,
  ...p
}: RoomControlsProps & { variant: 'floating' | 'phone' }) {
  const canShare = useCanShareScreen()
  const media = [
    p.canMic ? (
      <ControlButton
        key="mic"
        variant={variant}
        label={p.audio ? 'Turn off microphone' : 'Turn on microphone'}
        icon={p.audio ? <Mic /> : <MicOff />}
        tone={p.audio ? 'neutral' : 'off'}
        pressed={p.audio}
        disabled={p.busy === 'mic'}
        onClick={p.onToggleMic}
      />
    ) : null,
    p.canCam ? (
      <ControlButton
        key="cam"
        variant={variant}
        label={p.video ? 'Turn off camera' : 'Turn on camera'}
        icon={p.video ? <Video /> : <VideoOff />}
        tone={p.video ? 'neutral' : 'off'}
        pressed={p.video}
        disabled={p.busy === 'cam'}
        onClick={p.onToggleCam}
      />
    ) : null,
    p.presenter && canShare ? (
      <ControlButton
        key="screen"
        variant={variant}
        label={p.screen ? 'Stop sharing' : 'Share screen'}
        icon={<MonitorUp />}
        tone={p.screen ? 'active' : 'neutral'}
        pressed={p.screen}
        disabled={p.busy === 'screen'}
        onClick={p.onToggleScreen}
      />
    ) : null,
    p.presenter && p.hasBoard ? (
      <ControlButton
        key="board"
        variant={variant}
        label={p.boardActive ? 'Close whiteboard' : 'Open whiteboard'}
        icon={<Presentation />}
        tone={p.boardActive ? 'active' : 'neutral'}
        pressed={p.boardActive}
        disabled={p.busy === 'board'}
        onClick={p.onToggleBoard}
      />
    ) : null,
    p.presenter ? (
      <RecordButton
        key="rec"
        variant={variant}
        busy={p.busy === 'rec'}
        onToggle={p.onToggleRecording}
      />
    ) : null,
    !p.presenter ? (
      <HandButton
        key="hand"
        variant={variant}
        myStage={p.myStage}
        busy={p.busy === 'hand'}
        onRaise={p.onRaiseHand}
        onLower={p.onLowerHand}
        onLeaveStage={p.onLeaveStage}
      />
    ) : null,
  ]
  const exits = [
    <ControlButton
      key="leave"
      variant={variant}
      label="Leave class"
      icon={<LogOut />}
      tone="leave"
      disabled={p.busy === 'leave'}
      onClick={p.onLeave}
    />,
    p.presenter ? (
      <ControlButton
        key="end"
        variant={variant}
        label="End class for everyone"
        icon={<PhoneOff />}
        tone="end"
        disabled={p.busy === 'end'}
        onClick={p.onEnd}
      />
    ) : null,
  ]

  if (variant === 'phone') {
    return (
      <nav
        aria-label="Class controls"
        className="flex shrink-0 items-center justify-around gap-1 bg-board px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        {media}
        {exits}
      </nav>
    )
  }
  return (
    <TooltipProvider delay={300}>
      <nav aria-label="Class controls" className="flex shrink-0 justify-center px-2 pt-3">
        <div
          className={cn(
            'flex max-w-full items-center gap-2 rounded-full bg-board-2 p-2 shadow-lg ring-1 ring-board-line',
          )}
        >
          {media}
          <span aria-hidden className="mx-1 h-6 w-px bg-board-line" />
          {exits}
        </div>
      </nav>
    </TooltipProvider>
  )
})
