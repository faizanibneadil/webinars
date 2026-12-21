'use client'

import React from 'react'

import { cn } from '@/lib/utils'

import { PanelBadge } from './PanelBadge'
import { type PanelId, panelInfo } from './panels'

/** The rail button of a panel, where focus goes back when that panel closes. */
export const railButtonId = (id: PanelId) => `room-rail-${id}`

/** Laptop: the narrow strip at the far right. A click opens that panel; a second click closes it. */
export function IconRail({
  panels,
  open,
  presenter,
  waiting,
  onToggle,
}: {
  panels: PanelId[]
  open: PanelId | null
  presenter: boolean
  waiting: number
  onToggle: (id: PanelId) => void
}) {
  const item = (id: PanelId) => {
    const { label, Icon } = panelInfo[id]
    const active = open === id
    return (
      <li key={id}>
        <button
          type="button"
          id={railButtonId(id)}
          aria-pressed={active}
          aria-controls="room-side-panel"
          onClick={() => onToggle(id)}
          className="group flex w-16 flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] font-medium text-chalk-muted transition-colors hover:text-chalk focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marigold aria-pressed:text-chalk"
        >
          <span
            className={cn(
              'relative grid h-8 w-12 place-items-center rounded-full transition-colors group-hover:bg-white/10',
              active && 'bg-marigold text-on-marigold group-hover:bg-marigold',
            )}
          >
            <Icon className="size-5" aria-hidden />
            <PanelBadge
              id={id}
              open={active}
              presenter={presenter}
              waiting={waiting}
              placement="corner"
            />
          </span>
          {label}
        </button>
      </li>
    )
  }
  const main = panels.filter((id) => id !== 'devices')
  return (
    <nav aria-label="Class panels" className="flex w-[72px] shrink-0 flex-col items-center py-2">
      <ul className="flex flex-col items-center gap-2">{main.map(item)}</ul>
      {panels.includes('devices') ? (
        <ul className="mt-auto flex flex-col items-center">{item('devices')}</ul>
      ) : null}
    </nav>
  )
}
