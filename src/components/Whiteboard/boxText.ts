import type { Holdable } from './arrowEnds'
import { type Board, shapesOf } from './board'
import type { BoxShape, Point, TextShape } from './boardItems'
import { boxAt } from './geometry'

/** The box a text is written in: the smallest one around the text's middle. */
function boxOf(board: Board, text: TextShape): BoxShape | null {
  const x = text.x + text.w / 2
  const y = text.y + text.h / 2
  const around = shapesOf(board).filter(
    (s): s is BoxShape =>
      (s.kind === 'rectangle' || s.kind === 'ellipse' || s.kind === 'triangle') &&
      x >= s.x &&
      x <= s.x + s.w &&
      y >= s.y &&
      y <= s.y + s.h,
  )
  return around.sort((a, b) => a.w * a.h - b.w * b.h)[0] ?? null
}

/** The texts written in a box; they move along with it. */
export const textsIn = (board: Board, boxId: string): TextShape[] =>
  shapesOf(board).filter((s): s is TextShape => s.kind === 'text' && boxOf(board, s)?.id === boxId)

/**
 * The ids of the shapes an arrow from a to b holds on to ('' = none). On a text in a box that
 * is the box, unless both ends are in the same box: then it links the things inside it.
 */
export function heldBy(board: Board, a: Point, b: Point, near: number) {
  const under = [boxAt(board, a, near), boxAt(board, b, near)]
  const boxed = under.map((s: Holdable | null) =>
    s?.kind === 'text' ? (boxOf(board, s) ?? s) : s,
  )
  const [from, to] = (boxed[0]?.id === boxed[1]?.id ? under : boxed).map((s) => s?.id ?? '')
  return { from, to: to === from ? '' : to }
}
