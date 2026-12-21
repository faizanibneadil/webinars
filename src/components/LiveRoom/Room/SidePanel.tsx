'use client'

import { X } from 'lucide-react'
import React from 'react'

/** Laptop: the panel beside the icon rail, with its title and a close button. */
export function SidePanel({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  return (
    <aside
      id="room-side-panel"
      aria-label={title}
      className="flex h-full min-w-0 flex-col overflow-hidden rounded-2xl bg-background text-foreground"
    >
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border pr-2 pl-4">
        <h2 className="truncate font-display text-lg font-semibold">{title}</h2>
        <button
          type="button"
          aria-label={`Close ${title.toLowerCase()}`}
          onClick={onClose}
          className="grid size-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand"
        >
          <X className="size-5" aria-hidden />
        </button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </aside>
  )
}
