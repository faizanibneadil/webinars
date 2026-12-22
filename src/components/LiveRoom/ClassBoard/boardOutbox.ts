import type { Board } from '@/components/Whiteboard/board'
import type { BoardItem } from '@/components/Whiteboard/boardItems'

/**
 * The SDK allows five class messages a second per person, for everything together. The board
 * takes at most four of them, so moving a camera bubble or ending the class still gets through.
 */
export const SEND_EVERY_MS = 300
/** Text of one message at most; a big board goes out in several */
export const MESSAGE_CHARS = 16_000

type Send = (items: string, to?: string[]) => Promise<unknown>
type Letter = { to: string[]; ids: string[] }

/**
 * Sends a teacher's board changes to the class. Changes made between two messages go
 * together, and only the newest version of each item, so a long pencil stroke costs a few
 * messages. What could not be sent stays in line and is tried again.
 */
export function createBoardOutbox(read: () => Board, send: Send) {
  /** Changed items everyone needs */
  let changed = new Set<string>()
  /** The whole board, for people who asked for it */
  const letters: Letter[] = []
  let askers = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | null = null
  let lastSent = 0
  let lettersNext = false
  let closed = false

  /** As many of the ids as fit in one message, and the ids left over. */
  const pack = (ids: Iterable<string>) => {
    const items: string[] = []
    const rest: string[] = []
    let size = 2
    for (const id of ids) {
      const item: BoardItem | undefined = read().items.get(id)
      if (!item) continue // wiped meanwhile
      const json = JSON.stringify(item)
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
  const sendLetter = async () => {
    const letter = letters.shift()
    if (!letter) return
    const { json, empty, rest } = pack(letter.ids)
    if (rest.length) letters.unshift({ to: letter.to, ids: rest })
    if (empty) return
    try {
      await send(json, letter.to)
    } catch {
      letters.push(letter)
    }
  }

  const flush = async () => {
    timer = null
    lastSent = Date.now()
    if (askers.size) {
      // Everyone who asked meanwhile gets one answer: 300 students joining is not 300 messages
      letters.push({ to: [...askers], ids: [...read().items.keys()] })
      askers = new Set()
    }
    // In turns, so neither a busy teacher nor a wave of newcomers holds up the other
    const letterTurn = letters.length > 0 && (lettersNext || !changed.size)
    lettersNext = !letterTurn
    await (letterTurn ? sendLetter() : sendChanges())
    schedule()
  }
  const schedule = () => {
    if (closed || timer || (!changed.size && !letters.length && !askers.size)) return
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
