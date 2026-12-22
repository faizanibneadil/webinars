import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { readSavedBoard, saveBoard } from '@/components/LiveRoom/ClassBoard/boardMemory'
import {
  createBoardOutbox,
  MAX_TARGETS,
  MESSAGE_CHARS,
  SEND_EVERY_MS,
} from '@/components/LiveRoom/ClassBoard/boardOutbox'
import { Whiteboard } from '@/components/Whiteboard'
import { arrowEnds } from '@/components/Whiteboard/arrowEnds'
import {
  type Board,
  EMPTY_BOARD,
  freshBoard,
  isBoardOpen,
  mergeItems,
  shapesOf,
  viewOf,
} from '@/components/Whiteboard/board'
import { createBoardHistory } from '@/components/Whiteboard/boardHistory'
import type {
  ArrowShape,
  BoardItem,
  BoxShape,
  PencilShape,
  TextShape,
} from '@/components/Whiteboard/boardItems'
import { createBoardStore } from '@/components/Whiteboard/boardStore'
import { pointAt, zoomAt } from '@/components/Whiteboard/boardView'
import { shapeAt } from '@/components/Whiteboard/geometry'
import { drawArrow, dragShape } from '@/components/Whiteboard/gestures'
import { readItems } from '@/components/Whiteboard/readItem'

// Our own class whiteboard: what the board holds, arrows that follow their shapes, and how a
// teacher's changes reach the students.

const box = (id: string, x: number, y: number, v = 1, over: Partial<BoxShape> = {}): BoxShape => ({
  id,
  v,
  kind: 'rectangle',
  color: 'ink',
  x,
  y,
  w: 100,
  h: 100,
  ...over,
})
const arrow = (id: string, over: Partial<ArrowShape> = {}, v = 1): ArrowShape => ({
  id,
  v,
  kind: 'arrow',
  color: 'ink',
  x1: 0,
  y1: 0,
  x2: 10,
  y2: 10,
  from: '',
  to: '',
  ...over,
})
const text = (id: string, x: number, y: number, v = 1): TextShape => ({
  id,
  v,
  kind: 'text',
  color: 'ink',
  x,
  y,
  w: 40,
  h: 20,
  text: 'word',
})
const boardOf = (...items: BoardItem[]) => mergeItems(EMPTY_BOARD, items)
const ids = (b: Board) => shapesOf(b).map((s) => s.id)

describe('board items', () => {
  it('ends up the same whatever order, or how often, the items arrive', () => {
    const items: BoardItem[] = [
      box('a', 0, 0, 1),
      box('b', 0, 0, 2),
      { id: 'clear', kind: 'clear', v: 3 },
      box('c', 0, 0, 4),
      box('c', 50, 0, 5),
      { id: 'd', kind: 'gone', v: 6 },
      box('d', 0, 0, 4.5),
      { id: 'view', kind: 'view', x: 5, y: 5, w: 800, v: 2 },
    ]
    const one = boardOf(...items)
    const other = mergeItems(boardOf(...[...items].reverse()), items)
    for (const b of [one, other]) {
      expect(shapesOf(b)).toEqual([box('c', 50, 0, 5)])
      expect(viewOf(b)).toMatchObject({ x: 5, y: 5, w: 800 })
      expect(b.last).toBe(6)
    }
    expect(mergeItems(one, items)).toBe(one)
  })

  it('leaves out anything unusable in a message', () => {
    const list = [
      box('ok', 1, 1),
      { ...box('a', 1, 1), x: 'left' },
      { ...box('b', 1, 1), color: 'url(#x)' },
      { ...box('c', 1, 1), kind: 'image' },
      box('clear', 1, 1),
      { id: 'other', kind: 'view', x: 0, y: 0, w: 10, v: 1 },
      { id: 'p', v: 1, kind: 'pencil', color: 'red', points: [1, 2, 3] },
      null,
    ]
    expect(readItems(JSON.stringify(list))).toEqual([box('ok', 1, 1)])
    expect(readItems('{')).toEqual([])
    expect(readItems(undefined)).toEqual([])
  })
})

describe('arrows', () => {
  const a = box('a', 0, 0)
  const b = box('b', 300, 0)
  const held = arrow('z', { from: 'a', to: 'b' })

  it('stop at the outline of the shapes they hold, and follow when one moves', () => {
    const board = boardOf(a, b, held)
    expect(arrowEnds(board, held)).toEqual({ start: { x: 110, y: 50 }, end: { x: 290, y: 50 } })
    const moved = arrowEnds(mergeItems(board, [box('b', 0, 300, 2)]), held)
    expect(moved.start.x).toBeCloseTo(50)
    expect(moved.start.y).toBeCloseTo(110)
    expect(moved.end.y).toBeCloseTo(290)
  })

  it('meet circles and triangles on their own outline, not on their box', () => {
    const circle = box('b', 300, 300, 1, { kind: 'ellipse' })
    const { end } = arrowEnds(boardOf(a, circle, held), held)
    expect(Math.hypot(end.x - 350, end.y - 350)).toBeCloseTo(60)
    const triangle = box('b', 0, 300, 1, { kind: 'triangle' })
    expect(arrowEnds(boardOf(a, triangle, held), held).end.y).toBeCloseTo(290)
  })

  it('take hold of the shapes they are drawn between', () => {
    const store = createBoardStore()
    store.receive([a, b])
    const history = createBoardHistory(store)
    history.begin()
    drawArrow({ store, history, color: 'red', at: { x: 50, y: 50 }, unit: 1 }).move({
      x: 350,
      y: 50,
    })
    const drawn = shapesOf(store.get()).find((s) => s.kind === 'arrow')
    expect(drawn).toMatchObject({ from: 'a', to: 'b', color: 'red' })
  })

  it('hold the box, not the text written in it, and the text moves with its box', () => {
    const store = createBoardStore()
    store.receive([a, b, text('ta', 30, 40), text('tb', 330, 40), text('far', 700, 40)])
    const history = createBoardHistory(store)
    const start = { store, history, color: 'ink' as const, unit: 1 }
    history.begin()
    drawArrow({ ...start, at: { x: 50, y: 50 } }).move({ x: 350, y: 50 })
    const drawn = shapesOf(store.get()).find((s) => s.kind === 'arrow')
    expect(drawn).toMatchObject({ from: 'a', to: 'b' })
    history.begin()
    dragShape('b', { ...start, at: { x: 390, y: 90 } }).move({ x: 390, y: 290 })
    const y = (id: string) => (store.get().items.get(id) as BoxShape).y
    expect([y('b'), y('tb'), y('ta'), y('far')]).toEqual([200, 240, 40, 40])
    history.undo()
    expect([y('b'), y('tb')]).toEqual([0, 40])
  })

  it('link two texts in the same box to each other', () => {
    const store = createBoardStore()
    store.receive([box('a', 0, 0, 1, { w: 500 }), text('t1', 30, 40), text('t2', 330, 40)])
    const history = createBoardHistory(store)
    history.begin()
    drawArrow({ store, history, color: 'ink', at: { x: 50, y: 50 }, unit: 1 }).move({
      x: 350,
      y: 50,
    })
    const drawn = shapesOf(store.get()).find((s) => s.kind === 'arrow')
    expect(drawn).toMatchObject({ from: 't1', to: 't2' })
  })

  it('stay where they are when a held shape is deleted; undo brings both back', () => {
    const store = createBoardStore()
    store.receive([a, b, held])
    const history = createBoardHistory(store)
    history.begin()
    history.remove('b')
    expect(shapesOf(store.get())).toMatchObject([
      { id: 'a' },
      { id: 'z', from: 'a', to: '', x2: 290, y2: 50 },
    ])
    history.undo()
    expect(shapesOf(store.get())).toMatchObject([{ id: 'a' }, { id: 'b' }, { id: 'z', to: 'b' }])
  })
})

describe('drawing', () => {
  it('undoes one gesture at a time, and a cleared board', () => {
    const store = createBoardStore()
    store.receive([box('a', 0, 0), box('b', 300, 0)])
    const history = createBoardHistory(store)
    history.begin()
    const drag = dragShape('a', { store, history, color: 'ink', at: { x: 0, y: 0 }, unit: 1 })
    drag.move({ x: 10, y: 0 })
    drag.move({ x: 70, y: 20 })
    expect(shapesOf(store.get())[0]).toMatchObject({ x: 70, y: 20 })
    history.clear()
    expect(ids(store.get())).toEqual([])
    history.undo()
    expect(shapesOf(store.get())[0]).toMatchObject({ x: 70, y: 20 })
    expect(ids(store.get())).toEqual(['a', 'b'])
    history.undo()
    expect(shapesOf(store.get())[0]).toMatchObject({ x: 0, y: 0 })
  })

  it('clears other screens also when this one is already empty', () => {
    const store = createBoardStore()
    const sent: string[] = []
    store.onEdit((edited) => void sent.push(...edited))
    createBoardHistory(store).clear()
    expect(sent).toEqual(['clear'])
  })

  it('starts a leftover board over, but keeps what was done since', () => {
    const left = boardOf(
      box('old', 0, 0, 10),
      { id: 'view', kind: 'view', x: 900, y: 0, w: 400, v: 11 },
      { id: 'open', kind: 'open', on: true, v: 12 },
    )
    const over = mergeItems(left, freshBoard(20))
    expect([ids(over), isBoardOpen(over), viewOf(over).x]).toEqual([[], false, 0])
    // The teacher had opened the board and drawn before the clean-up came
    const drew = mergeItems(left, [box('new', 0, 0, 22), { id: 'open', kind: 'open', on: true, v: 21 }])
    const kept = mergeItems(drew, freshBoard(20))
    expect([ids(kept), isBoardOpen(kept)]).toEqual([['new'], true])
  })

  it('picks a line first, then the smallest box around the point', () => {
    const line: PencilShape = { id: 'l', v: 1, kind: 'pencil', color: 'ink', points: [0, 5, 90, 5] }
    const board = boardOf(line, box('small', 20, 20, 1, { w: 20, h: 20 }), box('zbig', 0, 0))
    expect(shapeAt(board, { x: 50, y: 7 }, 5)?.id).toBe('l')
    expect(shapeAt(board, { x: 30, y: 30 }, 5)?.id).toBe('small')
    expect(shapeAt(board, { x: 80, y: 80 }, 5)?.id).toBe('zbig')
    expect(shapeAt(board, { x: 500, y: 80 }, 5)).toBeNull()
  })

  it('zooms around the pointer', () => {
    const view = { x: 0, y: 0, w: 1600 }
    const sheet = { left: 100, top: 50, width: 800 }
    const pointer = { clientX: 300, clientY: 150 }
    const at = pointAt(view, sheet, pointer)
    expect(at).toEqual({ x: 400, y: 200 })
    const closer = zoomAt(view, 2, at)
    expect(closer.w).toBe(800)
    expect(pointAt(closer, sheet, pointer)).toEqual(at)
  })
})

describe('what students see', () => {
  const store = createBoardStore()
  store.receive([box('a', 0, 0), { id: 'view', kind: 'view', x: 100, y: 50, w: 800, v: 1 }])
  const html = (editable: boolean) =>
    renderToStaticMarkup(createElement(Whiteboard, { store, editable }))

  it("is the teacher's part of the board, with no tools and no read-only label", () => {
    expect(html(false)).toContain('viewBox="100 50 800 450"')
    expect(html(true)).toContain('viewBox="100 50 800 450"')
    expect(html(false)).not.toMatch(/<button|toolbar|read.?only|view.?only/i)
  })

  it('gives the teacher the tools', () => {
    for (const label of ['Pencil', 'Rectangle', 'Circle', 'Triangle', 'Arrow', 'Text'])
      expect(html(true)).toContain(`aria-label="${label}"`)
  })
})

describe('sending the board', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  const setup = (send: (items: string, to?: string[]) => Promise<unknown>) => {
    const store = createBoardStore()
    const outbox = createBoardOutbox(store.get, send)
    store.onEdit(outbox.change)
    return { store, outbox }
  }
  const edit = (x: number) => [box('a', x, 0)]

  it('sends at most four messages a second, with only the newest of each shape', async () => {
    const send = vi.fn(async (_items: string): Promise<void> => undefined)
    const { store } = setup(send)
    for (let i = 1; i <= 100; i++) {
      store.edit(edit(i))
      await vi.advanceTimersByTimeAsync(10)
    }
    expect(send.mock.calls.length).toBeLessThanOrEqual(4)
    await vi.advanceTimersByTimeAsync(SEND_EVERY_MS)
    const last = readItems(send.mock.calls.at(-1)![0])
    expect(last).toMatchObject([{ id: 'a', x: 100 }])
  })

  it('tries again when a message could not be sent', async () => {
    let fail = true
    const got = createBoardStore()
    const { store } = setup(async (items) => {
      if (fail) throw new Error('rate limit')
      got.receive(readItems(items))
    })
    store.edit(edit(1))
    await vi.advanceTimersByTimeAsync(SEND_EVERY_MS * 3)
    store.edit([box('b', 5, 5)])
    fail = false
    await vi.advanceTimersByTimeAsync(SEND_EVERY_MS * 2)
    expect(ids(got.get())).toEqual(['a', 'b'])
  })

  it('answers a wave of newcomers together, in small enough messages, while drawing goes on', async () => {
    const got = createBoardStore()
    const sizes: number[] = []
    let targets = 0
    const { store, outbox } = setup(async (items, to) => {
      sizes.push(items.length)
      targets = Math.max(targets, to?.length ?? 0)
      got.receive(readItems(items))
    })
    store.receive(Array.from({ length: 500 }, (_, i) => box(`s${1000 + i}`, i, i)))
    for (let i = 0; i < 300; i++) outbox.answer(`p${i}`)
    for (let i = 0; i < 40; i++) {
      store.edit(edit(i))
      await vi.advanceTimersByTimeAsync(100)
    }
    await vi.advanceTimersByTimeAsync(3000)
    // So many that it goes to the whole class
    expect(targets).toBeLessThanOrEqual(MAX_TARGETS)
    expect(ids(got.get()).length).toBeGreaterThanOrEqual(500)
    expect(sizes.length).toBeLessThan(25)
    expect(Math.max(...sizes)).toBeLessThanOrEqual(MESSAGE_CHARS)
  })

  it('takes no longer for students who keep arriving than for one, and opens at once', async () => {
    const shapes = 1000
    const asked = new Map<string, number>()
    const opened = new Map<string, number>()
    const complete = new Map<string, number>()
    const boards = new Map<string, ReturnType<typeof createBoardStore>>()
    let fail = false
    const { store, outbox } = setup(async (items, to) => {
      if (fail) throw new Error('not connected')
      for (const p of to ?? []) {
        boards.get(p)!.receive(readItems(items))
        const waited = Date.now() - asked.get(p)!
        const board = boards.get(p)!.get()
        if (isBoardOpen(board) && !opened.has(p)) opened.set(p, waited)
        if (shapesOf(board).length === shapes && !complete.has(p)) complete.set(p, waited)
      }
    })
    store.receive(Array.from({ length: shapes }, (_, i) => box(`s${1000 + i}`, i, i)))
    store.receive([{ id: 'open', kind: 'open', on: true, v: 1 }])
    const ask = (p: string) => {
      asked.set(p, Date.now())
      boards.set(p, createBoardStore())
      outbox.answer(p)
    }
    ask('alone')
    await vi.advanceTimersByTimeAsync(20_000)
    for (let i = 0; i < 40; i++) {
      ask(`p${i}`)
      await vi.advanceTimersByTimeAsync(500)
      fail = i === 20 // one lost connection on the way
    }
    await vi.advanceTimersByTimeAsync(20_000)
    expect(complete.size).toBe(41)
    const slowest = Math.max(...complete.values())
    expect(slowest).toBeLessThanOrEqual(complete.get('alone')! + 5 * SEND_EVERY_MS)
    expect(Math.max(...opened.values())).toBeLessThanOrEqual(5 * SEND_EVERY_MS)
  })
})

describe("the teacher's tab", () => {
  it('keeps the board through a reload, but not for the next session of the class', () => {
    const data = new Map<string, string>()
    const tab = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string): void => void data.set(k, v),
    }
    const board = boardOf(box('a', 1, 2), { id: 'open', kind: 'open', on: true, v: 2 })
    saveBoard(7, 'today', board, tab)
    const back = mergeItems(EMPTY_BOARD, readSavedBoard(7, 'today', tab))
    expect(ids(back)).toEqual(['a'])
    expect(isBoardOpen(back)).toBe(true)
    expect(readSavedBoard(7, 'tomorrow', tab)).toEqual([])
    expect(readSavedBoard(8, 'today', tab)).toEqual([])
  })
})
