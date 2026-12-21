'use client'

import React, { memo, useMemo, useState } from 'react'

import { useBoard, useMeetingObject, useStagePeople } from '../useMeeting'
import { BoardHost } from './BoardHost'
import type { BubblePosition } from './bubblePosition'
import { CameraBubble } from './CameraBubble'
import { featuredPresenter } from './featuredPresenter'
import { openedByStudent } from './openedByStudent'
import { ScreenVideo } from './ScreenVideo'
import { StageImage } from './StageImage'

/** What fills the stage, besides the camera bubble. */
type StageMode = 'board' | 'screen' | 'camera' | 'image'

/**
 * The stage: what students watch and what is recorded. One main thing at a time, the
 * whiteboard or a teacher's shared screen, with the teacher's camera in a round bubble on
 * top. With neither, the camera fills the stage; with the camera off too, an image.
 * Students never appear here (they only speak), and nothing else is drawn on it: no names,
 * no labels.
 */
export const Stage = memo(function Stage({
  presenter,
  whiteboard,
  hostId,
  bubble,
  image,
  onMoveBubble,
}: {
  presenter: boolean
  whiteboard: boolean
  hostId: number | null
  bubble: BubblePosition
  image: string | null
  onMoveBubble: (p: BubblePosition) => void
}) {
  const meeting = useMeetingObject()
  const people = useStagePeople(meeting)
  const board = useBoard(meeting, whiteboard)
  const boardOpen = board.active && !openedByStudent(meeting, board.enabledBy)

  // The board iframe is created once and kept after its first opening
  const [boardEl, setBoardEl] = useState<HTMLElement | null>(null)
  if (boardOpen && board.element && board.element !== boardEl) setBoardEl(board.element)

  const sharer = useMemo(() => people.find((p) => p.presenter && p.screen) ?? null, [people])
  const featured = useMemo(
    () => featuredPresenter(people, hostId, sharer),
    [people, hostId, sharer],
  )
  const mode: StageMode = boardOpen
    ? 'board'
    : sharer
      ? 'screen'
      : featured?.video
        ? 'camera'
        : 'image'

  return (
    <div
      data-testid="live-stage"
      data-mode={mode}
      className="relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-[14px] bg-board-2 @container-size"
    >
      {boardEl ? <BoardHost element={boardEl} hidden={!boardOpen} readOnly={!presenter} /> : null}
      <div className="absolute inset-0 bg-black" hidden={mode !== 'screen'}>
        <ScreenVideo sharer={mode === 'screen' ? sharer : null} />
      </div>
      {mode === 'image' ? <StageImage src={image} /> : null}
      {featured ? (
        <CameraBubble
          key={featured.userId}
          person={featured}
          fill={mode === 'camera'}
          position={bubble}
          movable={presenter}
          onMove={onMoveBubble}
        />
      ) : null}
    </div>
  )
})
