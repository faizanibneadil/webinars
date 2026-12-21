'use client'

import React from 'react'

import { cn } from '@/lib/utils'

import type { Person } from '../people'
import type { BubblePosition } from './bubblePosition'
import { CameraVideo } from './CameraVideo'
import { useBubbleDrag } from './useBubbleDrag'

/**
 * The teacher's camera on the stage: a round bubble over the screen or whiteboard, in the
 * same place for everyone, or the whole stage when nothing else is shown. One element for
 * both, so the video never restarts when the stage switches. Teachers can move the bubble.
 */
export function CameraBubble({
  person,
  fill,
  position,
  movable,
  onMove,
}: {
  person: Person
  fill: boolean
  position: BubblePosition
  movable: boolean
  onMove: (p: BubblePosition) => void
}) {
  const { dragging, handlers, keyMove } = useBubbleDrag(onMove)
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
      data-fill={fill || undefined}
      hidden={!person.video}
      style={place}
      className={cn(
        'absolute z-[2] overflow-hidden bg-black',
        fill
          ? 'inset-0'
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
            'aria-label': 'Camera bubble. Drag it, or use the arrow keys, to move it.',
          }
        : {})}
    >
      <CameraVideo
        person={person}
        className={fill ? 'object-contain' : 'pointer-events-none object-cover'}
      />
    </div>
  )
}
