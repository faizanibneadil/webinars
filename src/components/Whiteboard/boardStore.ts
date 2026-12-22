import { type Board, EMPTY_BOARD, mergeItems } from './board'
import type { BoardEdit, BoardItem } from './boardItems'

/**
 * One board and whoever watches it. Kept outside React state so a pencil stroke re-renders
 * the board only, not the room around it.
 */
export type BoardStore = {
  get: () => Board
  subscribe: (listener: () => void) => () => void
  /** A change made on this screen: gets a new version and goes to `onEdit` to be shared */
  edit: (edits: BoardEdit[]) => void
  /** Items made elsewhere */
  receive: (items: BoardItem[]) => void
  onEdit: (listener: (ids: string[]) => void) => () => void
}

export function createBoardStore(): BoardStore {
  let board = EMPTY_BOARD
  const listeners = new Set<() => void>()
  const editListeners = new Set<(ids: string[]) => void>()
  // A fraction of its own keeps two teachers' versions apart when they change the same
  // thing in the same millisecond
  const fraction = Math.floor(Math.random() * 1024) / 1024

  const receive = (items: BoardItem[]) => {
    const next = mergeItems(board, items)
    if (next === board) return
    board = next
    listeners.forEach((l) => l())
  }
  return {
    get: () => board,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    receive,
    edit: (edits) => {
      // Time based, so a teacher who starts over on another computer still comes after
      // everything the students already have
      let v = Math.max(Date.now(), Math.floor(board.last) + 1) + fraction
      receive(edits.map((e) => ({ ...e, v: v++ }) as BoardItem))
      editListeners.forEach((l) => l(edits.map((e) => e.id)))
    },
    onEdit: (listener) => {
      editListeners.add(listener)
      return () => void editListeners.delete(listener)
    },
  }
}
