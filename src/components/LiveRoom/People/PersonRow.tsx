'use client'

import { Hand, Mic, MicOff, Video } from 'lucide-react'
import React, { memo } from 'react'

import { cn } from '@/lib/utils'

import { panelStyles } from '../panelStyles'
import type { Person } from '../people'
import { PersonAvatar } from './PersonAvatar'

/** One person. Memoised: a row re-renders only when its person or its own state changes. */
export const PersonRow = memo(function PersonRow({
  p,
  canRemove,
  confirming,
  removing,
  onRemove,
  children,
}: {
  p: Person
  /** Teacher view: show the Remove button */
  canRemove: boolean
  confirming: boolean
  removing: boolean
  onRemove: (p: Person) => void
  children?: React.ReactNode
}) {
  return (
    <li className={panelStyles.row}>
      <div className="flex min-h-9 min-w-0 items-center gap-2">
        <PersonAvatar name={p.name} />
        {/* One line: the Watching list is drawn with one fixed row height. The Waiting and
            Hands lists, where the teacher decides who comes in, show the whole name. */}
        <span className="min-w-0 flex-1 truncate font-medium" title={p.name}>
          {p.name}
          {p.isSelf ? ' (you)' : ''}
        </span>
        {p.stage === 'REQUESTED_TO_JOIN_STAGE' ? (
          <Hand className="size-4 shrink-0 text-warning" aria-label="Hand raised" />
        ) : null}
        {p.onStage ? (
          <span className="flex shrink-0 items-center gap-1 text-muted-foreground [&_svg]:size-4">
            {p.audio ? <Mic aria-label="Mic on" /> : <MicOff aria-label="Mic off" />}
            {p.video ? <Video aria-label="Camera on" /> : null}
          </span>
        ) : null}
        {canRemove ? (
          <button
            type="button"
            className={cn(
              panelStyles.btnDanger,
              'h-8',
              confirming && 'bg-destructive text-white hover:bg-destructive/90',
            )}
            disabled={removing}
            aria-label={confirming ? `Confirm: remove ${p.name}` : `Remove ${p.name} from class`}
            onClick={() => onRemove(p)}
          >
            {confirming ? 'Sure?' : 'Remove'}
          </button>
        ) : null}
      </div>
      {children}
    </li>
  )
})
