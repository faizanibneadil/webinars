import { shapeById } from './board'
import type { BoardHistory } from './boardHistory'
import {
  type BoardColor,
  type BoardView,
  type BoxKind,
  LINE_WIDTH,
  MAX_POINTS,
  type Point,
  newShapeId,
} from './boardItems'
import type { BoardStore } from './boardStore'
import { heldBy, textsIn } from './boxText'
import { moveShape, rectBetween } from './geometry'

/** What a press-and-drag does with each tool. `move` gets every new board point. */
export type Gesture = { move: (p: Point) => void }

export type GestureStart = {
  store: BoardStore
  history: BoardHistory
  color: BoardColor
  at: Point
  /** Board units per screen pixel */
  unit: number
}

/** A box smaller than this is a slip of the hand, not a shape */
const MIN_SIZE = LINE_WIDTH * 2

export function drawPencil({ history, color, at, unit }: GestureStart): Gesture {
  let id = newShapeId()
  let points = [at.x, at.y]
  const put = () => history.put({ id, kind: 'pencil', color, points })
  put()
  return {
    move: (p) => {
      const [x, y] = points.slice(-2)
      if (Math.hypot(p.x - x, p.y - y) < 2 * unit) return
      if (points.length >= MAX_POINTS * 2) {
        // A very long line goes on as a new shape, so no class message grows too big
        id = newShapeId()
        points = [x, y]
      }
      points = [...points, p.x, p.y]
      put()
    },
  }
}

export function drawBox(kind: BoxKind, { history, color, at }: GestureStart): Gesture {
  const id = newShapeId()
  let started = false
  return {
    move: (p) => {
      const rect = rectBetween(at, p)
      if (!started && Math.max(rect.w, rect.h) < MIN_SIZE) return
      started = true
      history.put({ id, kind, color, ...rect })
    },
  }
}

/** An end on a box or a text holds on to it, and follows it from then on. */
export function drawArrow({ store, history, color, at, unit }: GestureStart): Gesture {
  const id = newShapeId()
  const near = 8 * unit
  let started = false
  return {
    move: (p) => {
      if (!started && Math.hypot(p.x - at.x, p.y - at.y) < MIN_SIZE) return
      started = true
      const held = heldBy(store.get(), at, p, near)
      history.put({ id, kind: 'arrow', color, x1: at.x, y1: at.y, x2: p.x, y2: p.y, ...held })
    },
  }
}

/** Moves a shape, and the text written in it. */
export function dragShape(id: string, { store, history, at }: GestureStart): Gesture {
  const board = store.get()
  const was = shapeById(board, id)
  const moving = was ? [was, ...textsIn(board, id)] : []
  return {
    move: (p) => history.put(...moving.map((s) => moveShape(s, p.x - at.x, p.y - at.y))),
  }
}

/** Slides the board under the pointer. Points come in screen pixels here (the view moves). */
export function dragView(store: BoardStore, view: BoardView, at: Point, unit: number): Gesture {
  return {
    move: (p) =>
      store.edit([
        {
          id: 'view',
          kind: 'view',
          x: view.x - (p.x - at.x) * unit,
          y: view.y - (p.y - at.y) * unit,
          w: view.w,
        },
      ]),
  }
}
