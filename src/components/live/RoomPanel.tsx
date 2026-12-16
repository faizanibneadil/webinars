'use client'

import React from 'react'

import { IconClose } from './icons'
import { useChatUnread, useHands, useMeetingObject } from './useMeeting'

export type Panel = 'people' | 'requests' | 'chat' | 'devices'

/** The side panel (a bottom sheet on phones) with its tabs. The open tab's body is children. */
export function RoomPanel({
  panel,
  tabs,
  presenter,
  onSelect,
  onClose,
  children,
}: {
  panel: Panel
  tabs: { id: Panel; label: string }[]
  presenter: boolean
  onSelect: (id: Panel) => void
  onClose: () => void
  children: React.ReactNode
}) {
  const meeting = useMeetingObject()
  const hands = useHands(meeting, presenter).length
  return (
    <aside className="room-panel" aria-label="Class panel">
      <div className="room-panel-head">
        <div className="room-tabs" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={panel === t.id}
              className={panel === t.id ? 'is-active' : undefined}
              onClick={() => onSelect(t.id)}
            >
              {t.label}
              {t.id === 'requests' && hands ? <span className="room-count">{hands}</span> : null}
              {t.id === 'chat' && panel !== 'chat' ? <ChatTabBadge /> : null}
            </button>
          ))}
        </div>
        <button type="button" className="room-icon-btn" aria-label="Close panel" onClick={onClose}>
          <IconClose />
        </button>
      </div>
      <div className="room-panel-body">{children}</div>
    </aside>
  )
}

/** Unread count on the Chat tab, subscribed on its own so messages don't re-render the panel */
function ChatTabBadge() {
  const unread = useChatUnread(useMeetingObject())
  return unread ? <span className="room-count">{unread}</span> : null
}
