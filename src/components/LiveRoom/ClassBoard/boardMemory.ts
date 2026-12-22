import type { Board } from '@/components/Whiteboard/board'
import type { BoardItem } from '@/components/Whiteboard/boardItems'
import { readItem } from '@/components/Whiteboard/readItem'

type Store = Pick<Storage, 'getItem' | 'setItem'>

const key = (roomId: number) => `class-board:${roomId}`

const browserStore = (): Store | null => {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage
  } catch {
    return null // storage blocked (private mode, site settings)
  }
}

/**
 * The board of the class going on, kept in the teacher's browser tab only, so that reloading
 * the page mid-class does not lose it. It belongs to one session of the class: the next one
 * starts with an empty board, as boards are not saved.
 */
export function readSavedBoard(
  roomId: number,
  session: string,
  store: Store | null = browserStore(),
): BoardItem[] {
  try {
    const saved = JSON.parse(store?.getItem(key(roomId)) ?? 'null')
    if (!saved || saved.session !== session || !Array.isArray(saved.items)) return []
    return saved.items.map(readItem).filter((i: BoardItem | null) => i !== null)
  } catch {
    return []
  }
}

export function saveBoard(
  roomId: number,
  session: string,
  board: Board,
  store: Store | null = browserStore(),
): void {
  try {
    store?.setItem(key(roomId), JSON.stringify({ session, items: [...board.items.values()] }))
  } catch {
    /* storage full or blocked: the board still works, it just does not survive a reload */
  }
}
