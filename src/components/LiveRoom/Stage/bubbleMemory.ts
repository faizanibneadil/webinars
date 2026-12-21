import { type BubblePosition, readBubble } from './bubblePosition'

type BubbleStore = Pick<Storage, 'getItem' | 'setItem'>

const key = (roomId: number) => `stage-bubble:${roomId}`

const browserStore = (): BubbleStore | null => {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage
  } catch {
    return null // storage blocked (private mode, site settings)
  }
}

/**
 * A teacher's last bubble spot for a class, kept in this browser tab. When the only teacher
 * reloads, nobody else can tell them where the bubble was, while students still see it there:
 * this puts it back in the same place for the teacher too.
 */
export const readSavedBubble = (
  roomId: number,
  store: BubbleStore | null = browserStore(),
): BubblePosition | null => {
  try {
    const saved = JSON.parse(store?.getItem(key(roomId)) ?? 'null') as {
      x?: unknown
      y?: unknown
    } | null
    return saved ? readBubble(saved.x, saved.y) : null
  } catch {
    return null
  }
}

export const saveBubble = (
  roomId: number,
  p: BubblePosition,
  store: BubbleStore | null = browserStore(),
): void => {
  try {
    store?.setItem(key(roomId), JSON.stringify(p))
  } catch {
    /* storage full or blocked: the bubble still works, it just is not remembered */
  }
}
