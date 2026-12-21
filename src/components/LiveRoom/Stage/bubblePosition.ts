/**
 * Where the camera bubble sits: x and y from 0 to 100 across the room the bubble can move in
 * (the stage less the bubble's size and a small margin), so 0/0 is the top-left corner and
 * 100/100 the bottom-right one on every screen size.
 */
export type BubblePosition = { x: number; y: number }

/** Bottom-right, like a picture-in-picture window */
export const DEFAULT_BUBBLE: BubblePosition = { x: 100, y: 100 }

const clamp = (n: number) => Math.min(100, Math.max(0, n))

/** A position from a message, or null when it is not one. */
export const readBubble = (x: unknown, y: unknown): BubblePosition | null =>
  typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)
    ? { x: clamp(x), y: clamp(y) }
    : null

/** The bubble's position when its centre is at (cx, cy) on a stage box, margin m. */
export const bubbleAt = (
  cx: number,
  cy: number,
  box: { left: number; top: number; width: number; height: number },
  m: number,
): BubblePosition => ({
  x: clamp(((cx - box.left - m) / Math.max(1, box.width - 2 * m)) * 100),
  y: clamp(((cy - box.top - m) / Math.max(1, box.height - 2 * m)) * 100),
})

/**
 * True when two positions are the same spot for the eye (under 1% apart). A click on the
 * bubble without moving it, or an arrow key at the edge, then sends nothing.
 */
export const samePlace = (a: BubblePosition, b: BubblePosition) =>
  Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1
