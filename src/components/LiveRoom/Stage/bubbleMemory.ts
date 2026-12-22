import { type Bubbles, flatBubbles, readBubbles } from './bubblePosition'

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
 * A teacher's last bubble spots for a class, kept in this browser tab. When the only teacher
 * reloads, nobody else can tell them where the bubble was, while students still see it there:
 * this puts it back in the same place for the teacher too.
 */
export const readSavedBubbles = (
  roomId: number,
  store: BubbleStore | null = browserStore(),
): Bubbles | null => {
  try {
    return readBubbles(JSON.parse(store?.getItem(key(roomId)) ?? 'null'))
  } catch {
    return null
  }
}

export const saveBubbles = (
  roomId: number,
  p: Bubbles,
  store: BubbleStore | null = browserStore(),
): void => {
  try {
    store?.setItem(key(roomId), JSON.stringify(flatBubbles(p)))
  } catch {
    /* storage full or blocked: the bubble still works, it just is not remembered */
  }
}
