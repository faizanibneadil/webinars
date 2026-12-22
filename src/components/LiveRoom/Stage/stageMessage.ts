import {
  type Bubbles,
  type BubbleSlot,
  flatBubbles,
  readBubble,
  readBubbles,
} from './bubblePosition'

export type StageState = {
  bubbles: Bubbles
  image: string | null
  /** The bubble drawn above the other when they overlap: the one moved last */
  top: BubbleSlot
}

/**
 * Which part of the stage a message changes: one bubble, the image, or ('') all of it (the
 * answer to a newcomer). Two teachers can change different parts at the same moment, so
 * each screen takes only the changed part and keeps the rest it already has.
 */
export type StagePart = BubbleSlot | 'image' | ''

const isSlot = (v: unknown): v is BubbleSlot => v === 'host' || v === 'coHost'

/** Only our own uploaded images (a presenter's message could carry any address). */
const readImage = (v: unknown): string | null | undefined =>
  v === '' ? null : typeof v === 'string' && v.startsWith('/api/media/') ? v : undefined

/** The class message for a stage change: plain values only (the SDK takes no nested objects). */
export const stageMessage = (s: StageState, part: StagePart) => ({
  ...flatBubbles(s.bubbles),
  image: s.image ?? '',
  top: s.top,
  part,
})

/** The stage after a teacher's message, or null when the message is not usable. */
export const applyStageMessage = (
  current: StageState,
  payload: Record<string, unknown>,
): StageState | null => {
  const { part } = payload
  if (isSlot(part)) {
    const spot = readBubble(payload[`${part}X`], payload[`${part}Y`])
    return spot ? { ...current, bubbles: { ...current.bubbles, [part]: spot }, top: part } : null
  }
  const image = readImage(payload.image)
  if (image === undefined) return null
  if (part === 'image') return { ...current, image }
  const bubbles = readBubbles(payload)
  return bubbles ? { bubbles, image, top: isSlot(payload.top) ? payload.top : current.top } : null
}
