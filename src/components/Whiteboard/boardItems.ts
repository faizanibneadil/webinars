/**
 * What a board is made of. Everything on it, the drawn shapes and also "is it open", "which
 * part is in view" and "wiped clean", is an item with an id and a version. The newest version
 * of an item wins, so screens that get the same items in any order, late or twice, end up
 * with the same board.
 */

export const BOARD_COLORS = ['ink', 'red', 'blue', 'green'] as const
export type BoardColor = (typeof BOARD_COLORS)[number]

/** Boxes an arrow can hold on to, drawn inside x, y, w, h. */
export const BOX_KINDS = ['rectangle', 'ellipse', 'triangle'] as const
export type BoxKind = (typeof BOX_KINDS)[number]

export type Point = { x: number; y: number }
export type Rect = Point & { w: number; h: number }

type Drawn = { id: string; v: number; color: BoardColor }

/** points: x, y, x, y... in board units */
export type PencilShape = Drawn & { kind: 'pencil'; points: number[] }
export type BoxShape = Drawn & Rect & { kind: BoxKind }
/** w and h are measured where it was typed, so every screen agrees on its size */
export type TextShape = Drawn & Rect & { kind: 'text'; text: string }
/** from / to: the shape each end holds on to ('' = a free end, at x1, y1 or x2, y2) */
export type ArrowShape = Drawn & {
  kind: 'arrow'
  x1: number
  y1: number
  x2: number
  y2: number
  from: string
  to: string
}
export type Shape = PencilShape | BoxShape | TextShape | ArrowShape

/** The part of the board in view: its left, top and width (the height follows BOARD_RATIO). */
export type BoardView = Point & { w: number }

export type BoardItem =
  | Shape
  /** A deleted shape */
  | { id: string; v: number; kind: 'gone' }
  | ({ id: 'view'; v: number; kind: 'view' } & BoardView)
  | { id: 'open'; v: number; kind: 'open'; on: boolean }
  /** Every shape older than this is wiped */
  | { id: 'clear'; v: number; kind: 'clear' }

type WithoutVersion<T> = T extends unknown ? Omit<T, 'v'> : never
/** A change to the board, before it gets its version */
export type BoardEdit = WithoutVersion<BoardItem>
export type ShapeEdit = WithoutVersion<Shape>

/** The board is always 16:9, on every screen, so all see exactly the same part of it. */
export const BOARD_RATIO = 16 / 9
export const DEFAULT_VIEW: BoardView = { x: 0, y: 0, w: 1600 }

export const LINE_WIDTH = 5
export const FONT_SIZE = 48
export const LINE_HEIGHT = FONT_SIZE * 1.25

/** Keep one shape small enough for one class message. */
export const MAX_POINTS = 600
export const MAX_TEXT = 1000

/** Ids sort by creation time, which is the drawing order (newer on top). */
export const newShapeId = () =>
  Date.now().toString(36).padStart(9, '0') + Math.random().toString(36).slice(2, 8)
