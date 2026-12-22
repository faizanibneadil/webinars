import { type Board, shapeById } from './board'
import type { ArrowShape, BoxShape, Point, TextShape } from './boardItems'

export type Holdable = BoxShape | TextShape

/** Space between an arrow's end and the shape it holds on to */
const GAP = 10

const centerOf = (s: Holdable): Point =>
  // A triangle's middle sits lower than its box's
  ({ x: s.x + s.w / 2, y: s.y + s.h * (s.kind === 'triangle' ? 2 / 3 : 1 / 2) })

/** The corners of a shape with straight sides. */
const cornersOf = (s: Holdable): Point[] =>
  s.kind === 'triangle'
    ? [
        { x: s.x + s.w / 2, y: s.y },
        { x: s.x + s.w, y: s.y + s.h },
        { x: s.x, y: s.y + s.h },
      ]
    : [
        { x: s.x, y: s.y },
        { x: s.x + s.w, y: s.y },
        { x: s.x + s.w, y: s.y + s.h },
        { x: s.x, y: s.y + s.h },
      ]

/** How far from the centre, along direction (dx, dy) of length 1, the outline is. */
function reach(s: Holdable, c: Point, dx: number, dy: number): number {
  if (s.kind === 'ellipse') {
    const k = Math.hypot(dx / Math.max(1, s.w / 2), dy / Math.max(1, s.h / 2))
    return 1 / k
  }
  const corners = cornersOf(s)
  let best = 0
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length]
    const ex = b.x - a.x
    const ey = b.y - a.y
    const cross = dx * ey - dy * ex
    if (Math.abs(cross) < 1e-9) return
    const along = ((a.x - c.x) * ey - (a.y - c.y) * ex) / cross
    const side = ((a.x - c.x) * dy - (a.y - c.y) * dx) / cross
    if (along > 0 && side >= 0 && side <= 1) best = Math.max(best, along)
  })
  return best
}

/** Where an arrow aimed at the middle of a shape, coming from `from`, stops: just outside. */
function edgeToward(s: Holdable, from: Point): Point {
  const c = centerOf(s)
  const length = Math.hypot(from.x - c.x, from.y - c.y)
  if (length < 1) return c
  const dx = (from.x - c.x) / length
  const dy = (from.y - c.y) / length
  const out = Math.min(length, reach(s, c, dx, dy) + GAP)
  return { x: c.x + dx * out, y: c.y + dy * out }
}

/** The shape an arrow end holds on to, while that shape exists. */
const held = (board: Board, id: string): Holdable | null => {
  const s = id ? shapeById(board, id) : null
  return s && s.kind !== 'pencil' && s.kind !== 'arrow' ? s : null
}

/** Where an arrow starts and ends right now: an end that holds a shape follows it. */
export function arrowEnds(board: Board, arrow: ArrowShape): { start: Point; end: Point } {
  const from = held(board, arrow.from)
  const to = held(board, arrow.to)
  const start = from ? centerOf(from) : { x: arrow.x1, y: arrow.y1 }
  const end = to ? centerOf(to) : { x: arrow.x2, y: arrow.y2 }
  return { start: from ? edgeToward(from, end) : start, end: to ? edgeToward(to, start) : end }
}
