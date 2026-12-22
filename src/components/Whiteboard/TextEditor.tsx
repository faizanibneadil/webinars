'use client'

import React, { useEffect, useRef, useState } from 'react'

import { cn } from '@/lib/utils'

import { BOARD_RATIO, type BoardView, FONT_SIZE, LINE_HEIGHT, MAX_TEXT } from './boardItems'
import { COLOR_CLASS } from './BoardShape'
import { round } from './geometry'
import type { EditedText } from './useBoardPointer'

/** The size of a text in board units, in the font it is typed in. */
function measure(text: string, fontFamily: string): { w: number; h: number } {
  const lines = text.split('\n')
  const ctx = document.createElement('canvas').getContext('2d')
  if (ctx) ctx.font = `${FONT_SIZE}px ${fontFamily}`
  const widths = lines.map((l) => ctx?.measureText(l).width ?? l.length * FONT_SIZE * 0.55)
  return { w: round(Math.max(...widths)), h: lines.length * LINE_HEIGHT }
}

/**
 * Typing on the board, right where the text will be. Students see it as it is typed. Enter
 * starts a new line; Esc or a click elsewhere finishes.
 */
export function TextEditor({
  text,
  view,
  onChange,
  onDone,
}: {
  text: EditedText
  view: BoardView
  onChange: (text: EditedText) => void
  onDone: () => void
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const [value, setValue] = useState(text.text)
  const [width, setWidth] = useState(text.w)
  useEffect(() => ref.current?.focus({ preventScroll: true }), [])

  // cqw: hundredths of the sheet's width, so the letters scale with the board
  const cqw = (units: number) => `${(units / view.w) * 100}cqw`
  return (
    <textarea
      ref={ref}
      aria-label="Text on the board"
      value={value}
      maxLength={MAX_TEXT}
      rows={value.split('\n').length}
      spellCheck={false}
      onChange={(e) => {
        const next = e.target.value
        const size = measure(next, getComputedStyle(e.target).fontFamily)
        setValue(next)
        setWidth(size.w)
        onChange({ ...text, ...size, text: next })
      }}
      onKeyDown={(e) => {
        // The board's own keys (Delete, undo) are not for someone typing
        e.stopPropagation()
        if (e.key !== 'Escape') return
        // Marked as handled: the room closes its side panel on an Esc nobody else took
        e.preventDefault()
        e.currentTarget.blur()
      }}
      onBlur={onDone}
      style={{
        left: `${((text.x - view.x) / view.w) * 100}%`,
        top: `${((text.y - view.y) / (view.w / BOARD_RATIO)) * 100}%`,
        width: cqw(width + FONT_SIZE),
        fontSize: cqw(FONT_SIZE),
        lineHeight: cqw(LINE_HEIGHT),
      }}
      className={cn(
        'absolute resize-none overflow-hidden border-0 bg-transparent p-0 font-sans whitespace-pre outline-1 outline-offset-4 outline-blue-500 outline-dashed',
        COLOR_CLASS[text.color],
      )}
    />
  )
}
