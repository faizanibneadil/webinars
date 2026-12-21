'use client'

import React from 'react'

import { useChatUnread, useHands, useMeetingObject } from '../useMeeting'
import type { PanelId } from './panels'

const placements = {
  corner: 'absolute -top-1 -right-1',
  beside: 'absolute -top-1.5 left-[calc(100%-4px)]',
}
type Placement = keyof typeof placements

/** The number, with words for screen readers ("16 unread messages, Chat" rather than "16Chat"). */
function Count({ n, what, placement }: { n: number; what: string; placement: Placement }) {
  if (!n) return null
  return (
    <span
      className={`${placements[placement]} grid h-[18px] min-w-[18px] place-items-center rounded-full bg-marigold px-1 text-[11px] leading-none font-bold text-on-marigold`}
    >
      <span aria-hidden>{n > 99 ? '99+' : n}</span>
      <span className="sr-only">{`${n} ${what},`}</span>
    </span>
  )
}

function ChatCount({ placement }: { placement: Placement }) {
  return (
    <Count n={useChatUnread(useMeetingObject())} what="unread messages" placement={placement} />
  )
}

function HandsCount({ placement }: { placement: Placement }) {
  return <Count n={useHands(useMeetingObject()).length} what="raised hands" placement={placement} />
}

/**
 * The number on a panel's icon: unread messages, raised hands, students waiting to join.
 * Each subscribes on its own, so a chat message re-renders only its badge.
 */
export function PanelBadge({
  id,
  open,
  presenter,
  waiting,
  placement,
}: {
  id: PanelId
  open: boolean
  presenter: boolean
  /** Teachers: students in the waiting room */
  waiting: number
  /** On the corner of a rail icon, or just right of a tab's icon */
  placement: Placement
}) {
  if (id === 'chat') return open ? null : <ChatCount placement={placement} />
  if (id === 'hands' && presenter) return <HandsCount placement={placement} />
  if (id === 'people' && presenter)
    return <Count n={waiting} what="waiting to join" placement={placement} />
  return null
}
