/**
 * Where the camera bubble sits: x and y from 0 to 100 across the room the bubble can move in
 * (the stage, or the whiteboard's sheet, less the bubble's size and a small margin), so 0/0
 * is the top-left corner and 100/100 the bottom-right one on every screen size.
 */
export type BubblePosition = { x: number; y: number }

/** Each teacher camera on the stage has its own spot: the host's and a co-host's. */
export type BubbleSlot = 'host' | 'coHost'
export type Bubbles = Record<BubbleSlot, BubblePosition>

/** Along the bottom: the host on the left, the co-host on the right */
export const DEFAULT_BUBBLES: Bubbles = { host: { x: 0, y: 100 }, coHost: { x: 100, y: 100 } }

const clamp = (n: number) => Math.min(100, Math.max(0, n))

/** A position from a message, or null when it is not one. */
export const readBubble = (x: unknown, y: unknown): BubblePosition | null =>
  typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)
    ? { x: clamp(x), y: clamp(y) }
    : null

/**
 * Both spots as plain numbers, the way a class message (which takes no nested objects) and
 * the teacher's saved copy carry them.
 */
export type FlatBubbles = { hostX: number; hostY: number; coHostX: number; coHostY: number }

export const flatBubbles = ({ host, coHost }: Bubbles): FlatBubbles => ({
  hostX: host.x,
  hostY: host.y,
  coHostX: coHost.x,
  coHostY: coHost.y,
})

/** Both spots from a message or saved value, or null when it does not hold both. */
export const readBubbles = (v: unknown): Bubbles | null => {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>
  const host = readBubble(o.hostX, o.hostY)
  const coHost = readBubble(o.coHostX, o.coHostY)
  return host && coHost ? { host, coHost } : null
}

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
