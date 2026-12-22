import { arrowEnds, type Holdable } from './arrowEnds'
import { type Board, shapesOf } from './board'
import type { Point, Rect, Shape, ShapeEdit } from './boardItems'

/** The box from one corner to the opposite one, whichever way it was dragged. */
export const rectBetween = (a: Point, b: Point): Rect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(a.x - b.x),
  h: Math.abs(a.y - b.y),
})

/** The points of a line shape: a pencil stroke, or an arrow's two ends. */
function lineOf(board: Board, s: Shape): Point[] {
  if (s.kind === 'arrow') {
    const { start, end } = arrowEnds(board, s)
    return [start, end]
  }
  if (s.kind !== 'pencil') return []
  return Array.from({ length: s.points.length / 2 }, (_, i) => ({
    x: s.points[i * 2],
    y: s.points[i * 2 + 1],
  }))
}

export function boundsOf(board: Board, s: Shape): Rect {
  if (s.kind !== 'arrow' && s.kind !== 'pencil') return { x: s.x, y: s.y, w: s.w, h: s.h }
  const line = lineOf(board, s)
  const xs = line.map((p) => p.x)
  const ys = line.map((p) => p.y)
  return rectBetween(
    { x: Math.min(...xs), y: Math.min(...ys) },
    { x: Math.max(...xs), y: Math.max(...ys) },
  )
}

function distanceToLine(p: Point, line: Point[]): number {
  let best = Math.hypot(p.x - line[0].x, p.y - line[0].y)
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]
    const dx = line[i].x - a.x
    const dy = line[i].y - a.y
    const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)
    const along = Math.min(1, Math.max(0, t))
    best = Math.min(best, Math.hypot(p.x - a.x - dx * along, p.y - a.y - dy * along))
  }
  return best
}

const isHoldable = (s: Shape): s is Holdable => s.kind !== 'pencil' && s.kind !== 'arrow'

/**
 * The box or text at a point, `near` units of slack around it. With one inside another, the
 * smaller one: the big one can still be picked beside it.
 */
export function boxAt(board: Board, p: Point, near: number): Holdable | null {
  const under = shapesOf(board)
    .filter(isHoldable)
    .filter(
      (s) =>
        p.x >= s.x - near && p.x <= s.x + s.w + near && p.y >= s.y - near && p.y <= s.y + s.h + near,
    )
  return under.sort((a, b) => a.w * a.h - b.w * b.h)[0] ?? null
}

/** The shape at a point: a line right there first (newest on top), else the box around it. */
export function shapeAt(board: Board, p: Point, near: number): Shape | null {
  const line = shapesOf(board)
    .reverse()
    .find((s) => !isHoldable(s) && distanceToLine(p, lineOf(board, s)) <= near)
  return line ?? boxAt(board, p, near)
}

/** The shape moved by (dx, dy). An arrow's held ends stay with their shapes. */
export function moveShape(s: Shape, dx: number, dy: number): ShapeEdit {
  if (s.kind === 'pencil')
    return { ...s, points: s.points.map((n, i) => round(n + (i % 2 ? dy : dx))) }
  if (s.kind === 'arrow')
    return { ...s, x1: s.x1 + dx, y1: s.y1 + dy, x2: s.x2 + dx, y2: s.y2 + dy }
  return { ...s, x: s.x + dx, y: s.y + dy }
}

/** One decimal is finer than the eye sees at any zoom, and keeps class messages small. */
export const round = (n: number) => Math.round(n * 10) / 10
