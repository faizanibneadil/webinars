'use client'

import type React from 'react'
import { useRef } from 'react'

import { shapeById, viewOf } from './board'
import type { BoardHistory } from './boardHistory'
import { type BoardColor, FONT_SIZE, newShapeId, type TextShape } from './boardItems'
import type { BoardStore } from './boardStore'
import type { BoardTool } from './boardTools'
import { pointAt } from './boardView'
import {
  drawArrow,
  drawBox,
  drawPencil,
  dragShape,
  dragView,
  type Gesture,
  type GestureStart,
} from './gestures'
import { boxAt, shapeAt } from './geometry'

/** Text being typed: a new one, or one that was already on the board */
export type EditedText = Omit<TextShape, 'v'>

/** How close (in screen pixels) counts as touching a thin line */
const TOUCH_SLACK = 8

/** The mouse, pen or finger on the board. A second finger is ignored. */
export function useBoardPointer({
  store,
  history,
  tool,
  color,
  onSelect,
  onEditText,
}: {
  store: BoardStore
  history: BoardHistory
  tool: BoardTool
  color: BoardColor
  onSelect: (id: string | null) => void
  onEditText: (text: EditedText) => void
}) {
  const active = useRef<{ pointerId: number; gesture: Gesture | null } | null>(null)

  const read = (e: { clientX: number; clientY: number }, svg: Element) => {
    const box = svg.getBoundingClientRect()
    const view = viewOf(store.get())
    return { at: pointAt(view, box, e), unit: view.w / Math.max(1, box.width), view }
  }

  const startGesture = (e: React.PointerEvent<SVGSVGElement>): Gesture | null => {
    const { at, unit, view } = read(e, e.currentTarget)
    if (tool === 'hand') return dragView(store, view, { x: e.clientX, y: e.clientY }, unit)
    const start: GestureStart = { store, history, color, at, unit }
    if (tool === 'select') {
      const shape = shapeAt(store.get(), at, TOUCH_SLACK * unit)
      onSelect(shape?.id ?? null)
      if (!shape) return null
      history.begin()
      return dragShape(shape.id, start)
    }
    if (tool === 'text') return null
    history.begin()
    if (tool === 'pencil') return drawPencil(start)
    if (tool === 'arrow') return drawArrow(start)
    return drawBox(tool, start)
  }

  const openText = (e: React.MouseEvent<SVGSVGElement>) => {
    const { at, unit } = read(e, e.currentTarget)
    const board = store.get()
    const under = boxAt(board, at, TOUCH_SLACK * unit)
    if (under?.kind === 'text') onEditText(under)
    else if (tool === 'text')
      onEditText({
        id: newShapeId(),
        kind: 'text',
        color,
        x: at.x,
        y: at.y - FONT_SIZE * 0.6,
        w: 0,
        h: 0,
        text: '',
      })
  }

  const end = (e: React.PointerEvent) => {
    if (active.current?.pointerId === e.pointerId) active.current = null
  }

  return {
    onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => {
      if (e.button !== 0 || active.current) return
      e.currentTarget.setPointerCapture(e.pointerId)
      active.current = { pointerId: e.pointerId, gesture: startGesture(e) }
    },
    onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => {
      const now = active.current
      if (now?.pointerId !== e.pointerId || !now.gesture) return
      if (tool === 'hand') return now.gesture.move({ x: e.clientX, y: e.clientY })
      // The browser bundles fast pen moves into one event; the pencil wants all of them
      const all = tool === 'pencil' ? (e.nativeEvent.getCoalescedEvents?.() ?? []) : []
      const svg = e.currentTarget
      for (const move of all.length ? all : [e.nativeEvent]) now.gesture.move(read(move, svg).at)
    },
    onPointerUp: end,
    onPointerCancel: end,
    // After the press is over, so the click does not take the focus from the text box
    onClick: (e: React.MouseEvent<SVGSVGElement>) => {
      if (tool === 'text') openText(e)
    },
    onDoubleClick: (e: React.MouseEvent<SVGSVGElement>) => {
      if (tool === 'select') openText(e)
    },
  }
}

/** The text as it is on the board now (typing changes it), or null once it is gone. */
export const textOnBoard = (store: BoardStore, id: string): TextShape | null => {
  const s = shapeById(store.get(), id)
  return s?.kind === 'text' ? s : null
}
