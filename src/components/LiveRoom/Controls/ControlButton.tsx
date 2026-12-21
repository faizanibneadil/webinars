'use client'

import React from 'react'

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

/**
 * neutral: a normal control. off: mic or camera turned off (red, as in Meet).
 * active: something running (sharing, board open, recording, hand raised).
 * leave / end: the ways out, red.
 */
export type ControlTone = 'neutral' | 'off' | 'active' | 'leave' | 'end'

const tones: Record<ControlTone, string> = {
  neutral: 'bg-white/10 text-chalk hover:bg-white/20',
  off: 'bg-red-600 text-white hover:bg-red-500',
  active: 'bg-marigold text-on-marigold hover:bg-marigold-strong',
  leave: 'bg-white/10 text-red-300 hover:bg-red-600 hover:text-white',
  end: 'bg-red-600 text-white hover:bg-red-500',
}

export type ControlButtonProps = {
  label: string
  icon: React.ReactNode
  onClick: () => void
  tone?: ControlTone
  /** On or off, for toggles (mic, camera, share...) */
  pressed?: boolean
  disabled?: boolean
  /** Laptop bar: round button with a tooltip. Phone bar: shares the bar's width, no tooltip. */
  variant: 'floating' | 'phone'
}

/** One icon button of the room's control bar. The label is its accessible name. */
export function ControlButton({
  label,
  icon,
  onClick,
  tone = 'neutral',
  pressed,
  disabled,
  variant,
}: ControlButtonProps) {
  const className = cn(
    'grid place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marigold disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-5',
    variant === 'floating' ? 'size-11 shrink-0' : 'h-11 max-w-14 min-w-0 flex-1',
    tones[tone],
  )
  if (variant === 'phone') {
    return (
      <button
        type="button"
        aria-label={label}
        aria-pressed={pressed}
        disabled={disabled}
        onClick={onClick}
        className={className}
      >
        {icon}
      </button>
    )
  }
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={label}
        aria-pressed={pressed}
        disabled={disabled}
        onClick={onClick}
        className={className}
      >
        {icon}
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={8}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
