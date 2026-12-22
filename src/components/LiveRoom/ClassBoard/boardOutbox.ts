import type { Board } from '@/components/Whiteboard/board'
import type { BoardItem } from '@/components/Whiteboard/boardItems'

/**
 * The SDK allows five class messages a second per person, for everything together. The board
 * takes at most four of them, so moving a camera bubble or ending the class still gets through.
 */
export const SEND_EVERY_MS = 300
/** Text of one message at most; a big board goes out in several */
export const MESSAGE_CHARS = 16_000
/** With more people waiting than this, their part goes to the whole class: it harms nobody */
export const MAX_TARGETS = 100
/** Go along in every answer, so a newcomer's board opens at once, at the right place */
const FIRST_IDS = ['open', 'clear', 'view']

type Send = (items: string, to?: string[]) => Promise<unknown>
/** People who asked for the board at the same time, and the items they still need */
type Newcomers = { to: string[]; left: Set<string> }

/**
 * Sends a teacher's board changes to the class. Changes made between two messages go
 * together, and only the newest version of each item, so a long pencil stroke costs a few
 * messages. What could not be sent stays in line and is tried again.
 */
export function createBoardOutbox(read: () => Board, send: Send) {
  /** Changed items everyone needs */
  let changed = new Set<string>()
  /** Longest waiting first */
  let waiting: Newcomers[] = []
  let askers = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | null = null
  let lastSent = 0
  let answerNext = false
  let closed = false

  /** As many of the ids as fit in one message, and the ids left over. */
  const pack = (ids: Iterable<string>) => {
    const items: string[] = []
    const rest: string[] = []
    let size = 2
    for (const id of ids) {
      const item: BoardItem | undefined = read().items.get(id)
      if (!item) continue // wiped meanwhile
      // Once full, the others are not even turned into text
      const json = rest.length ? '' : JSON.stringify(item)
      if (rest.length || (items.length && size + json.length + 1 > MESSAGE_CHARS)) rest.push(id)
      else {
        items.push(json)
        size += json.length + 1
      }
    }
    return { json: `[${items.join(',')}]`, empty: !items.length, rest }
  }

  const sendChanges = async () => {
    const taken = changed
    const { json, empty, rest } = pack(taken)
    changed = new Set(rest)
    if (empty) return
    try {
      await send(json)
    } catch {
      changed = new Set([...taken, ...changed])
    }
  }
  /**
   * The next part of the board, for everyone waiting. Someone who asks halfway joins in and
   * gets the start afterwards, so the wait depends on the size of the board only, not on how
   * many people are joining.
   */
  const sendAnswer = async () => {
    const part = new Set([FIRST_IDS, ...waiting.map((n) => [...n.left])].flat())
    const { json, empty, rest } = pack(part)
    const to = [...new Set(waiting.flatMap((n) => n.to))]
    rest.forEach((id) => part.delete(id))
    for (const n of waiting) part.forEach((id) => n.left.delete(id))
    waiting = waiting.filter((n) => n.left.size)
    if (empty) return
    try {
      await send(json, to.length > MAX_TARGETS ? undefined : to)
    } catch {
      waiting.unshift({ to, left: part })
    }
  }

  const flush = async () => {
    timer = null
    lastSent = Date.now()
    if (askers.size) {
      waiting.push({ to: [...askers], left: new Set(read().items.keys()) })
      askers = new Set()
    }
    // In turns, so neither a busy teacher nor a wave of newcomers holds up the other
    const answerTurn = waiting.length > 0 && (answerNext || !changed.size)
    answerNext = !answerTurn
    await (answerTurn ? sendAnswer() : sendChanges())
    schedule()
  }
  const schedule = () => {
    if (closed || timer || (!changed.size && !waiting.length && !askers.size)) return
    timer = setTimeout(() => void flush(), Math.max(0, lastSent + SEND_EVERY_MS - Date.now()))
  }

  return {
    change: (ids: Iterable<string>) => {
      for (const id of ids) changed.add(id)
      schedule()
    },
    /** Send this person the whole board */
    answer: (peerId: string) => {
      askers.add(peerId)
      schedule()
    },
    close: () => {
      closed = true
      if (timer) clearTimeout(timer)
    },
  }
}
