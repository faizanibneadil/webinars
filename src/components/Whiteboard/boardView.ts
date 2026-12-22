import { BOARD_RATIO, type BoardView, type Point } from './boardItems'
import { round } from './geometry'

const MIN_WIDTH = 400
const MAX_WIDTH = 8000

/** The board point under a pointer. */
export const pointAt = (
  view: BoardView,
  box: { left: number; top: number; width: number },
  pointer: { clientX: number; clientY: number },
): Point => {
  const scale = view.w / Math.max(1, box.width)
  return {
    x: round(view.x + (pointer.clientX - box.left) * scale),
    y: round(view.y + (pointer.clientY - box.top) * scale),
  }
}

/** Zoomed by `factor` (above 1 = closer), keeping the board point `at` where it is on screen. */
export function zoomAt(view: BoardView, factor: number, at: Point = centerOfView(view)): BoardView {
  const w = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, view.w / factor))
  const k = w / view.w
  return { x: at.x - (at.x - view.x) * k, y: at.y - (at.y - view.y) * k, w }
}

const centerOfView = (view: BoardView): Point => ({
  x: view.x + view.w / 2,
  y: view.y + view.w / BOARD_RATIO / 2,
})
