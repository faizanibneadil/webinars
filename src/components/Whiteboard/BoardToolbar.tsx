'use client'

import { Eraser, Trash2, Undo2, ZoomIn, ZoomOut } from 'lucide-react'
import React from 'react'

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

import { BOARD_COLORS, type BoardColor } from './boardItems'
import { COLOR_CLASS } from './BoardShape'
import { BOARD_TOOLS, type BoardTool } from './boardTools'

function ToolButton({
  label,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string
  /** For a choice (tool, colour): whether it is the current one */
  pressed?: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={label}
        aria-pressed={pressed}
        disabled={disabled}
        onClick={onClick}
        className={cn(
          'grid size-9 shrink-0 place-items-center rounded-lg text-chalk transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-marigold disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-[18px]',
          pressed && 'bg-marigold text-on-marigold hover:bg-marigold-strong',
        )}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={6}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

const Divider = () => <span aria-hidden className="mx-1 h-5 w-px bg-white/20 max-sm:hidden" />

/** The teacher's drawing tools, above the sheet so they never cover it. */
export function BoardToolbar({
  tool,
  color,
  canDelete,
  onTool,
  onColor,
  onUndo,
  onDelete,
  onClear,
  onZoom,
}: {
  tool: BoardTool
  color: BoardColor
  canDelete: boolean
  onTool: (tool: BoardTool) => void
  onColor: (color: BoardColor) => void
  onUndo: () => void
  onDelete: () => void
  onClear: () => void
  onZoom: (factor: number) => void
}) {
  return (
    <TooltipProvider delay={300}>
      <div
        role="toolbar"
        aria-label="Whiteboard tools"
        className="flex shrink-0 flex-wrap items-center justify-center gap-0.5 px-1 py-1.5 sm:gap-1 sm:px-2"
      >
        {BOARD_TOOLS.map(({ id, label, icon: Icon }) => (
          <ToolButton key={id} label={label} pressed={tool === id} onClick={() => onTool(id)}>
            <Icon />
          </ToolButton>
        ))}
        <Divider />
        {BOARD_COLORS.map((c) => (
          <ToolButton
            key={c}
            label={c === 'ink' ? 'Dark ink' : `${c[0].toUpperCase()}${c.slice(1)} ink`}
            pressed={color === c}
            onClick={() => onColor(c)}
          >
            <span
              className={cn('size-4 rounded-full bg-current ring-2 ring-white', COLOR_CLASS[c])}
            />
          </ToolButton>
        ))}
        <Divider />
        <ToolButton label="Undo" onClick={onUndo}>
          <Undo2 />
        </ToolButton>
        <ToolButton label="Delete selected" disabled={!canDelete} onClick={onDelete}>
          <Trash2 />
        </ToolButton>
        <ToolButton label="Clear the board" onClick={onClear}>
          <Eraser />
        </ToolButton>
        <Divider />
        <ToolButton label="Zoom out" onClick={() => onZoom(0.8)}>
          <ZoomOut />
        </ToolButton>
        <ToolButton label="Zoom in" onClick={() => onZoom(1.25)}>
          <ZoomIn />
        </ToolButton>
      </div>
    </TooltipProvider>
  )
}
