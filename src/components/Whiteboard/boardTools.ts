import {
  Circle,
  Hand,
  type LucideIcon,
  MousePointer2,
  MoveUpRight,
  Pencil,
  Square,
  Triangle,
  Type,
} from 'lucide-react'

export type BoardTool =
  | 'select'
  | 'hand'
  | 'pencil'
  | 'rectangle'
  | 'ellipse'
  | 'triangle'
  | 'arrow'
  | 'text'

export const BOARD_TOOLS: { id: BoardTool; label: string; icon: LucideIcon; cursor: string }[] = [
  { id: 'select', label: 'Select and move', icon: MousePointer2, cursor: 'cursor-default' },
  { id: 'hand', label: 'Move the board', icon: Hand, cursor: 'cursor-grab active:cursor-grabbing' },
  { id: 'pencil', label: 'Pencil', icon: Pencil, cursor: 'cursor-crosshair' },
  { id: 'rectangle', label: 'Rectangle', icon: Square, cursor: 'cursor-crosshair' },
  { id: 'ellipse', label: 'Circle', icon: Circle, cursor: 'cursor-crosshair' },
  { id: 'triangle', label: 'Triangle', icon: Triangle, cursor: 'cursor-crosshair' },
  { id: 'arrow', label: 'Arrow', icon: MoveUpRight, cursor: 'cursor-crosshair' },
  { id: 'text', label: 'Text', icon: Type, cursor: 'cursor-text' },
]
