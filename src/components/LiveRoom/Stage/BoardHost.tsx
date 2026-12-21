'use client'

import React, { useEffect, useRef } from 'react'

import { lockBoardFrame } from '../joinFlow'

/** Swallow an input event that reached the shield (it never reaches the frame). */
const block = (e: React.SyntheticEvent) => {
  e.preventDefault()
  e.stopPropagation()
}

/**
 * Hosts the whiteboard plugin's element (one iframe for the meeting). Mounted the first time
 * the board opens and then kept: closing the board hides it, so reopening is instant and the
 * board keeps its state.
 *
 * Students only watch the board: the plugin itself lets everyone edit (RealtimeKit presets do
 * not control whiteboard editing), so for them the frame is inert and a transparent shield on
 * top takes every pointer, touch, wheel and keyboard event. No label says so: students see
 * the board exactly as the teacher draws it. Teachers draw as usual.
 */
export function BoardHost({
  element,
  hidden,
  readOnly,
}: {
  element: HTMLElement
  hidden: boolean
  readOnly: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const host = ref.current
    if (!host) return
    if (readOnly) lockBoardFrame(element)
    host.insertBefore(element, host.firstChild)
    return () => {
      if (element.parentNode === host) host.removeChild(element)
    }
  }, [element, readOnly])
  return (
    <div
      ref={ref}
      hidden={hidden}
      data-testid="stage-board"
      className="absolute inset-0 overflow-hidden bg-white [&>iframe]:block [&>iframe]:size-full"
    >
      {readOnly ? (
        <div
          data-testid="board-shield"
          aria-label="Whiteboard"
          role="img"
          onPointerDown={block}
          onClick={block}
          onDoubleClick={block}
          onContextMenu={block}
          onDragOver={block}
          onDrop={block}
          className="absolute inset-0 z-[1] cursor-default touch-none select-none [-webkit-touch-callout:none]"
        />
      ) : null}
    </div>
  )
}
