'use client'

import type React from 'react'
import { useRef, useState } from 'react'

import { type BubblePosition, bubbleAt } from './bubblePosition'

/** Least distance from the bubble's centre to the edge, in bubble widths (CameraBubble's --m) */
const MARGIN = 0.55
/** One arrow key press moves the bubble this far (in % of its room to move). */
const STEP = 5

type Grab = {
  box: DOMRect
  m: number
  /** Where in the bubble it was grabbed, from its centre, so it does not jump */
  dx: number
  dy: number
}

/**
 * Teachers drag the camera bubble with a mouse, a finger or the arrow keys. While dragging
 * only this screen moves it; on drop `onDrop` shares the new place with everyone.
 */
export function useBubbleDrag(onDrop: (p: BubblePosition) => void) {
  const grab = useRef<Grab | null>(null)
  const [dragging, setDragging] = useState<BubblePosition | null>(null)

  const at = (e: React.PointerEvent) => {
    const g = grab.current!
    return bubbleAt(e.clientX - g.dx, e.clientY - g.dy, g.box, g.m)
  }

  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return
    const el = e.currentTarget
    const room = el.offsetParent
    if (!room) return
    const b = el.getBoundingClientRect()
    grab.current = {
      box: room.getBoundingClientRect(),
      m: b.width * MARGIN,
      dx: e.clientX - (b.left + b.width / 2),
      dy: e.clientY - (b.top + b.height / 2),
    }
    el.setPointerCapture(e.pointerId)
    setDragging(at(e))
  }
  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (grab.current) setDragging(at(e))
  }
  const onPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    if (!grab.current) return
    const p = at(e)
    grab.current = null
    setDragging(null)
    onDrop(p)
  }
  const keyMove = (from: BubblePosition) => (e: React.KeyboardEvent) => {
    const d: Record<string, [number, number]> = {
      ArrowLeft: [-STEP, 0],
      ArrowRight: [STEP, 0],
      ArrowUp: [0, -STEP],
      ArrowDown: [0, STEP],
    }
    const move = d[e.key]
    if (!move) return
    e.preventDefault()
    const clamp = (n: number) => Math.min(100, Math.max(0, n))
    onDrop({ x: clamp(from.x + move[0]), y: clamp(from.y + move[1]) })
  }

  return {
    dragging,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
    keyMove,
  }
}
