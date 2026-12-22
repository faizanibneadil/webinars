'use client'

import React, { memo, useMemo, useState } from 'react'

import { Whiteboard } from '@/components/Whiteboard'
import { cn } from '@/lib/utils'

import type { ClassBoard } from '../ClassBoard/useClassBoard'
import { useMeetingObject, useStagePeople } from '../useMeeting'
import type { BubblePosition, Bubbles, BubbleSlot } from './bubblePosition'
import { CameraBubble } from './CameraBubble'
import { ScreenVideo } from './ScreenVideo'
import { StageImage } from './StageImage'
import { useSheetPlace } from './useSheetPlace'
import { useStageCameras } from './useStageCameras'

/** What fills the stage, besides the camera bubbles. */
type StageMode = 'board' | 'screen' | 'camera' | 'image'

/**
 * The stage: what students watch and what is recorded. One main thing at a time, the
 * whiteboard or a teacher's shared screen, with the host's and a co-host's cameras in round
 * bubbles on top (each only while on). With neither, the cameras fill the stage, side by
 * side when both are on; with the cameras off too, an image.
 * Students never appear here (they only speak), and nothing else is drawn on it: no names,
 * no labels.
 */
export const Stage = memo(function Stage({
  presenter,
  board,
  hostId,
  bubbles,
  topBubble,
  image,
  onMoveBubble,
}: {
  presenter: boolean
  board: ClassBoard
  hostId: number | null
  bubbles: Bubbles
  topBubble: BubbleSlot
  image: string | null
  onMoveBubble: (slot: BubbleSlot, p: BubblePosition) => void
}) {
  const meeting = useMeetingObject()
  const people = useStagePeople(meeting)
  const sharer = useMemo(() => people.find((p) => p.presenter && p.screen) ?? null, [people])
  const cameras = useStageCameras(people, hostId)
  const [stage, setStage] = useState<HTMLDivElement | null>(null)
  const [sheet, setSheet] = useState<HTMLDivElement | null>(null)
  const sheetPlace = useSheetPlace(stage, sheet)
  const mode: StageMode = board.open
    ? 'board'
    : sharer
      ? 'screen'
      : cameras.length > 0
        ? 'camera'
        : 'image'
  const fillOf = (slot: BubbleSlot) =>
    mode !== 'camera' ? null : cameras.length === 1 ? 'whole' : slot === 'host' ? 'left' : 'right'

  return (
    <div
      ref={setStage}
      data-testid="live-stage"
      data-mode={mode}
      className="relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-[14px] bg-board-2 @container-size"
    >
      {mode === 'board' ? (
        <Whiteboard store={board.store} editable={presenter} sheetRef={setSheet} />
      ) : null}
      <div className="absolute inset-0 bg-black" hidden={mode !== 'screen'}>
        <ScreenVideo sharer={mode === 'screen' ? sharer : null} />
      </div>
      {mode === 'image' ? <StageImage src={image} /> : null}
      {/* The room the bubbles have: the stage, or the board's sheet. There their size follows
          the sheet alone, so they cover the same part of the drawing on every screen. */}
      <div
        style={sheetPlace ?? undefined}
        className={cn(
          'pointer-events-none absolute @container-size',
          sheetPlace ? '[--bubble:22cqmin]' : 'inset-0 [--bubble:clamp(72px,22cqmin,180px)]',
        )}
      >
        {cameras.map(({ person, slot }) => (
          <CameraBubble
            key={person.userId}
            person={person}
            slot={slot}
            fill={fillOf(slot)}
            position={bubbles[slot]}
            onTop={slot === topBubble}
            movable={presenter}
            onMove={onMoveBubble}
          />
        ))}
      </div>
    </div>
  )
})
