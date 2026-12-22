'use client'

import React from 'react'

import { cn } from '@/lib/utils'

import type { Person } from '../people'
import type { BubblePosition, BubbleSlot } from './bubblePosition'
import { CameraVideo } from './CameraVideo'
import { useBubbleDrag } from './useBubbleDrag'

/** How a camera fills an otherwise empty stage: all of it, or its half when two are on. */
export type CameraFill = 'whole' | 'left' | 'right'

const FILL_CLASS: Record<CameraFill, string> = {
  whole: 'inset-0',
  left: 'inset-y-0 left-0 w-1/2',
  right: 'inset-y-0 right-0 w-1/2',
}

/**
 * A teacher's camera on the stage: a round bubble over the screen or whiteboard, in the same
 * place for everyone, or (nothing else shown) the whole stage, or half of it next to the
 * other teacher's camera. One element for all, so the video never restarts when the stage
 * switches. Teachers can move the bubble.
 */
export function CameraBubble({
  person,
  slot,
  fill,
  position,
  onTop,
  movable,
  onMove,
}: {
  person: Person
  slot: BubbleSlot
  fill: CameraFill | null
  position: BubblePosition
  onTop: boolean
  movable: boolean
  onMove: (slot: BubbleSlot, p: BubblePosition) => void
}) {
  const { dragging, handlers, keyMove } = useBubbleDrag((p) => onMove(slot, p))
  const pos = dragging ?? position
  const drag = movable && !fill
  const place = fill
    ? undefined
    : ({
        left: `calc(var(--m) + (100% - 2 * var(--m)) * ${pos.x / 100})`,
        top: `calc(var(--m) + (100% - 2 * var(--m)) * ${pos.y / 100})`,
      } as React.CSSProperties)
  return (
    <div
      data-testid="camera-bubble"
      data-slot={slot}
      data-fill={fill ?? undefined}
      style={place}
      className={cn(
        'absolute overflow-hidden bg-black',
        dragging ? 'z-[4]' : onTop ? 'z-[3]' : 'z-[2]',
        fill
          ? FILL_CLASS[fill]
          : 'size-(--bubble) -translate-1/2 rounded-full shadow-[0_8px_24px_rgb(0_0_0/0.45)] ring-2 ring-white/85 [--bubble:clamp(72px,22cqmin,180px)] [--m:calc(var(--bubble)/2_+_8px)]',
        !fill &&
          !dragging &&
          'transition-[left,top] duration-300 ease-out motion-reduce:transition-none',
        drag && 'cursor-grab touch-none select-none active:cursor-grabbing',
      )}
      {...(drag
        ? {
            ...handlers,
            onKeyDown: keyMove(position),
            tabIndex: 0,
            role: 'group',
            'aria-label': `${person.name}'s camera. Drag it, or use the arrow keys, to move it.`,
          }
        : {})}
    >
      {/* A half is tall and narrow: a 16:9 camera kept whole there would be mostly black
          bands, so it is cropped to fill (faces sit in the middle), like a video call tile */}
      <CameraVideo
        person={person}
        className={fill === 'whole' ? 'object-contain' : 'pointer-events-none object-cover'}
      />
    </div>
  )
}
