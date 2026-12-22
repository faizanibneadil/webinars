import { arrowEnds } from './arrowEnds'
import { shapeById, shapesOf } from './board'
import type { BoardEdit, Shape, ShapeEdit } from './boardItems'
import type { BoardStore } from './boardStore'

/** Per step: how each touched shape was before it (null = it did not exist) */
type Step = Map<string, Shape | null>

const MAX_STEPS = 100

/** A teacher's own changes to the shapes, with undo. One gesture is one step. */
export function createBoardHistory(store: BoardStore) {
  const steps: Step[] = []

  const remember = (id: string) => {
    const step = steps[steps.length - 1]
    if (step && !step.has(id)) step.set(id, shapeById(store.get(), id))
  }
  const begin = () => {
    steps.push(new Map())
    if (steps.length > MAX_STEPS) steps.shift()
  }
  const put = (...shapes: ShapeEdit[]) => {
    shapes.forEach((s) => remember(s.id))
    store.edit(shapes)
  }
  return {
    /** Start a new undo step; every `put` until the next one belongs to it */
    begin,
    put,
    /** Delete a shape. Arrows that held it stay where they are, with a free end. */
    remove: (id: string) => {
      const board = store.get()
      const freed = shapesOf(board).flatMap((s) => {
        if (s.kind !== 'arrow' || s.id === id || (s.from !== id && s.to !== id)) return []
        const { start, end } = arrowEnds(board, s)
        const ends = { x1: start.x, y1: start.y, x2: end.x, y2: end.y }
        return [{ ...s, ...ends, from: s.from === id ? '' : s.from, to: s.to === id ? '' : s.to }]
      })
      remember(id)
      put(...freed)
      store.edit([{ id, kind: 'gone' }])
    },
    clear: () => {
      // Also when the board is empty here: another screen may still show something
      begin()
      shapesOf(store.get()).forEach((s) => remember(s.id))
      store.edit([{ id: 'clear', kind: 'clear' }])
    },
    undo: () => {
      let step = steps.pop()
      // A gesture that changed nothing is no step
      while (step && !step.size) step = steps.pop()
      if (!step) return
      store.edit([...step].map(([id, was]): BoardEdit => was ?? { id, kind: 'gone' }))
    },
  }
}
export type BoardHistory = ReturnType<typeof createBoardHistory>
