'use client'

import React, { useRef, useState } from 'react'

import { cn } from '@/lib/utils'

import { shapeById, viewOf } from './board'
import { BoardCanvas } from './BoardCanvas'
import { createBoardHistory } from './boardHistory'
import type { BoardColor } from './boardItems'
import type { BoardStore } from './boardStore'
import { BoardToolbar } from './BoardToolbar'
import { BOARD_TOOLS, type BoardTool } from './boardTools'
import { zoomAt } from './boardView'
import { boundsOf } from './geometry'
import { TextEditor } from './TextEditor'
import { useBoard } from './useBoard'
import { type EditedText, textOnBoard, useBoardPointer } from './useBoardPointer'
import { useBoardWheel } from './useBoardWheel'

/** The board as a teacher has it: the tools and the sheet to draw on. */
export function BoardEditor({
  store,
  sheetRef,
}: {
  store: BoardStore
  sheetRef?: React.Ref<HTMLDivElement>
}) {
  const board = useBoard(store)
  const view = viewOf(board)
  const [history] = useState(() => createBoardHistory(store))
  const [tool, setTool] = useState<BoardTool>('pencil')
  const [color, setColor] = useState<BoardColor>('ink')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editing, setEditing] = useState<EditedText | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  useBoardWheel(svgRef, store)

  const selected = selectedId ? shapeById(board, selectedId) : null
  const pointer = useBoardPointer({
    store,
    history,
    tool,
    color,
    onSelect: setSelectedId,
    onEditText: (text) => {
      history.begin()
      setSelectedId(null)
      setEditing(text)
    },
  })

  const pickTool = (next: BoardTool) => {
    setTool(next)
    setSelectedId(null)
  }
  const deleteSelected = () => {
    if (!selected) return
    history.begin()
    history.remove(selected.id)
    setSelectedId(null)
  }
  const finishText = () => {
    const typed = editing && textOnBoard(store, editing.id)
    if (typed && !typed.text.trim()) history.remove(typed.id)
    setEditing(null)
    // The click that ended the typing must not start another text
    pickTool('select')
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') history.undo()
    else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) deleteSelected()
    else return
    e.preventDefault()
  }

  const bounds = selected ? boundsOf(board, selected) : null
  const cursor = BOARD_TOOLS.find((t) => t.id === tool)?.cursor
  return (
    <div className="flex size-full flex-col" onKeyDown={onKeyDown}>
      <BoardToolbar
        tool={tool}
        color={color}
        canDelete={Boolean(selected)}
        onTool={pickTool}
        onColor={setColor}
        onUndo={history.undo}
        onDelete={deleteSelected}
        onClear={history.clear}
        onZoom={(factor) => store.edit([{ id: 'view', kind: 'view', ...zoomAt(view, factor) }])}
      />
      <div className="min-h-0 flex-1">
        <BoardCanvas
          ref={svgRef}
          sheetRef={sheetRef}
          board={board}
          view={view}
          hiddenId={editing?.id}
          tabIndex={0}
          role="application"
          aria-label="Whiteboard"
          className={cn('absolute inset-0 size-full touch-none outline-none select-none', cursor)}
          {...pointer}
          overlay={
            editing ? (
              <TextEditor
                key={editing.id}
                text={editing}
                view={view}
                onChange={(text) => history.put(text)}
                onDone={finishText}
              />
            ) : null
          }
        >
          {bounds ? (
            <rect
              data-testid="board-selection"
              x={bounds.x - 10}
              y={bounds.y - 10}
              width={bounds.w + 20}
              height={bounds.h + 20}
              fill="none"
              strokeWidth={2}
              strokeDasharray="8 6"
              className="pointer-events-none stroke-blue-500"
            />
          ) : null}
        </BoardCanvas>
      </div>
    </div>
  )
}
