'use client'

import React from 'react'

import { IconClose } from './icons'

export type Panel = 'people' | 'requests' | 'chat' | 'devices'

/** The side panel (a bottom sheet on phones) with its tabs. The open tab's body is children. */
export function RoomPanel({
  panel,
  tabs,
  hands,
  unread,
  onSelect,
  onClose,
  children,
}: {
  panel: Panel
  tabs: { id: Panel; label: string }[]
  hands: number
  unread: number
  onSelect: (id: Panel) => void
  onClose: () => void
  children: React.ReactNode
}) {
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
              {t.id === 'chat' && unread && panel !== 'chat' ? (
                <span className="room-count">{unread}</span>
              ) : null}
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
