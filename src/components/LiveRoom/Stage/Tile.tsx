'use client'

import { MicOff } from 'lucide-react'
import React, { memo } from 'react'

import { cn } from '@/lib/utils'

import { initials, type Person } from '../people'
import { SpeakingRing } from './SpeakingRing'
import { TileVideo } from './TileVideo'
import { tileClass } from './tileStyles'

/** One person on stage: camera or initials, name, mic state, speaking ring. */
export const Tile = memo(function Tile({ person, small }: { person: Person; small?: boolean }) {
  return (
    <figure className={tileClass(small)}>
      <TileVideo person={person} />
      {!person.video ? (
        <div aria-hidden className="absolute inset-0 grid place-items-center">
          <span
            className={cn(
              'grid aspect-square w-[clamp(48px,22%,112px)] place-items-center rounded-full bg-marigold font-display font-bold text-on-marigold',
              small ? 'text-base' : 'text-[clamp(1.25rem,3vw,2.25rem)]',
            )}
          >
            {initials(person.name)}
          </span>
        </div>
      ) : null}
      <figcaption className="absolute bottom-2 left-2 m-0 inline-flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-lg bg-board/80 px-2 py-1 text-xs font-semibold text-chalk sm:text-sm">
        {!person.audio ? <MicOff className="size-4 shrink-0" aria-label="Muted" /> : null}
        <span className="truncate">
          {person.name}
          {person.isSelf ? ' (you)' : ''}
        </span>
        {person.presenter ? <span className="text-marigold">Teacher</span> : null}
      </figcaption>
      <SpeakingRing peerId={person.peerId} audio={person.audio} />
    </figure>
  )
})
