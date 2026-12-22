import React from 'react'

import { arrowEnds } from './arrowEnds'
import { type Board, shapesOf } from './board'
import { BOARD_RATIO, type BoardView } from './boardItems'
import { BoardArrow, BoardShape } from './BoardShape'

/**
 * The white 16:9 sheet, as large as fits in the space around it, with everything drawn on it.
 * Its shape is the same on every screen, so a phone shows exactly what the teacher's laptop
 * shows, only smaller.
 */
export function BoardCanvas({
  board,
  view,
  hiddenId,
  sheetRef,
  children,
  overlay,
  ...svgProps
}: {
  board: Board
  view: BoardView
  /** A shape not to draw (the text being typed) */
  hiddenId?: string
  sheetRef?: React.Ref<HTMLDivElement>
  /** Extra SVG on top of the shapes */
  children?: React.ReactNode
  /** HTML on top of the sheet */
  overlay?: React.ReactNode
} & React.SVGProps<SVGSVGElement>) {
  return (
    <div className="grid size-full place-items-center overflow-hidden [container-type:size]">
      <div
        ref={sheetRef}
        data-slot="board-sheet"
        data-testid="board-sheet"
        className="@container relative aspect-video w-[min(100cqw,calc(100cqh*16/9))] overflow-hidden rounded-lg bg-white"
      >
        <svg
          viewBox={`${view.x} ${view.y} ${view.w} ${view.w / BOARD_RATIO}`}
          className="absolute inset-0 size-full"
          {...svgProps}
        >
          {shapesOf(board).map((s) => {
            if (s.id === hiddenId) return null
            if (s.kind !== 'arrow') return <BoardShape key={s.id} shape={s} />
            const { start, end } = arrowEnds(board, s)
            return (
              <BoardArrow
                key={s.id}
                color={s.color}
                x1={start.x}
                y1={start.y}
                x2={end.x}
                y2={end.y}
              />
            )
          })}
          {children}
        </svg>
        {overlay}
      </div>
    </div>
  )
}
