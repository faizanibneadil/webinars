import { type BoardItem, type BoardView, DEFAULT_VIEW, type Shape } from './boardItems'

export type Board = {
  items: ReadonlyMap<string, BoardItem>
  /** The newest version on this board; the next change goes above it */
  last: number
}

export const EMPTY_BOARD: Board = { items: new Map(), last: 0 }

/** Makes any board empty, closed and unmoved as of version v; newer changes stay. */
export const freshBoard = (v: number): BoardItem[] => [
  { id: 'clear', kind: 'clear', v },
  { id: 'open', kind: 'open', on: false, v },
  { id: 'view', kind: 'view', ...DEFAULT_VIEW, v },
]

const isShape = (i: BoardItem): i is Shape =>
  i.kind !== 'gone' && i.kind !== 'view' && i.kind !== 'open' && i.kind !== 'clear'

/** Shapes and deleted shapes: what a wipe takes away (the view and open state stay). */
const isWipeable = (i: BoardItem) => isShape(i) || i.kind === 'gone'

/** The board with these items added: per id the newest version wins. */
export function mergeItems(board: Board, incoming: readonly BoardItem[]): Board {
  const items = new Map(board.items)
  let last = board.last
  let changed = false
  for (const item of incoming) {
    const wiped = isWipeable(item) && item.v <= (items.get('clear')?.v ?? 0)
    if (wiped || item.v <= (items.get(item.id)?.v ?? 0)) continue
    items.set(item.id, item)
    if (item.kind === 'clear')
      for (const [id, old] of items) if (isWipeable(old) && old.v <= item.v) items.delete(id)
    last = Math.max(last, item.v)
    changed = true
  }
  return changed ? { items, last } : board
}

/** The shapes to draw, oldest first (newer ones on top). */
export const shapesOf = (board: Board): Shape[] =>
  [...board.items.values()].filter(isShape).sort((a, b) => (a.id < b.id ? -1 : 1))

export const shapeById = (board: Board, id: string): Shape | null => {
  const item = board.items.get(id)
  return item && isShape(item) ? item : null
}

export const viewOf = (board: Board): BoardView => {
  const view = board.items.get('view')
  return view?.kind === 'view' ? view : DEFAULT_VIEW
}

export const isBoardOpen = (board: Board): boolean => {
  const open = board.items.get('open')
  return open?.kind === 'open' && open.on
}
