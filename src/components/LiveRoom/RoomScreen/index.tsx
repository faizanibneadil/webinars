import Link from 'next/link'
import React from 'react'

import { BrandMark } from '@/components/ui/icons'
import { site } from '@/lib/site'

/**
 * The dark full-screen frame around every message outside the room itself: lobby,
 * "connecting", waiting, ended, not allowed. Server-safe (no client code).
 */
export function RoomScreen({
  classTitle,
  busy,
  children,
}: {
  /** The class name above the message */
  classTitle?: React.ReactNode
  busy?: boolean
  children: React.ReactNode
}) {
  return (
    <main
      aria-busy={busy || undefined}
      className="grid min-h-dvh grid-rows-[auto_1fr] bg-board bg-[radial-gradient(120%_80%_at_50%_0%,var(--color-board-2)_0%,var(--color-board)_60%)] px-5 pt-5 pb-10 text-chalk sm:px-10"
    >
      <Link
        href="/dashboard"
        aria-label={`${site.name} home`}
        className="inline-flex items-center gap-2.5 justify-self-start font-display text-xl font-bold text-chalk no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marigold [&_svg]:size-8"
      >
        <BrandMark /> <span>{site.name}</span>
      </Link>
      <div
        aria-live="polite"
        className="grid w-full max-w-[640px] place-self-center justify-items-center gap-4 text-center"
      >
        {classTitle ? (
          <p className="m-0 font-semibold text-marigold [overflow-wrap:anywhere]">{classTitle}</p>
        ) : null}
        {children}
      </div>
    </main>
  )
}
