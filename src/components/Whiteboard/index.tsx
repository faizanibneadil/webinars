'use client'

import React from 'react'

import { viewOf } from './board'
import { BoardCanvas } from './BoardCanvas'
import { BoardEditor } from './BoardEditor'
import type { BoardStore } from './boardStore'
import { useBoard } from './useBoard'
import { useSmoothView } from './useSmoothView'

/**
 * Our own class whiteboard. Teachers draw on it; students watch the same part of it that the
 * teacher has in view. It knows nothing of the class: LiveRoom/ClassBoard shares the store.
 */
export function Whiteboard({
  store,
  editable,
  sheetRef,
}: {
  store: BoardStore
  editable: boolean
  /** The white sheet itself, for whoever lays something over it */
  sheetRef?: React.Ref<HTMLDivElement>
}) {
  const Board = editable ? BoardEditor : WatchedBoard
  return <Board store={store} sheetRef={sheetRef} />
}

function WatchedBoard({
  store,
  sheetRef,
}: {
  store: BoardStore
  sheetRef?: React.Ref<HTMLDivElement>
}) {
  const board = useBoard(store)
  const view = useSmoothView(viewOf(board))
  return (
    <BoardCanvas
      board={board}
      view={view}
      sheetRef={sheetRef}
      role="img"
      aria-label="Whiteboard"
    />
  )
}
