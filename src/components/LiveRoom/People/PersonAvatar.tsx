import React from 'react'

import { initials } from '../people'

/** Initials in a marigold circle. */
export function PersonAvatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="grid size-8 shrink-0 place-items-center rounded-full bg-marigold text-xs font-bold text-on-marigold"
    >
      {initials(name)}
    </span>
  )
}
