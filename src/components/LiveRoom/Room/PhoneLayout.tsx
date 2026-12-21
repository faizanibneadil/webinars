'use client'

import React from 'react'

import { RoomControls, type RoomControlsProps } from '../Controls'
import type { PanelId } from './panels'
import { PhoneTabs } from './PhoneTabs'

/**
 * Phones and tablets (under 1024 px), top to bottom: the stage on the top half, the tabs
 * (Chat, People...) with the open tab below it, and the control bar fixed at the bottom.
 * Held sideways the screen is too short to stack them, so the tabs move to a column on the
 * right and the stage keeps the full height above the bar.
 */
export function PhoneLayout({
  stage,
  controls,
  panels,
  panel,
  presenter,
  waiting,
  onSelectPanel,
  children,
}: {
  stage: React.ReactNode
  controls: RoomControlsProps
  panels: PanelId[]
  panel: PanelId
  presenter: boolean
  waiting: number
  onSelectPanel: (id: PanelId) => void
  /** The open tab's body */
  children: React.ReactNode
}) {
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-board text-chalk landscape:grid landscape:grid-cols-[minmax(0,1fr)_minmax(280px,40%)] landscape:grid-rows-[minmax(0,1fr)_auto]">
      <section
        aria-label="Stage"
        className="flex h-[50dvh] shrink-0 flex-col p-2 landscape:h-auto landscape:min-h-0"
      >
        {stage}
      </section>
      <PhoneTabs
        panels={panels}
        current={panel}
        presenter={presenter}
        waiting={waiting}
        onSelect={onSelectPanel}
      >
        {children}
      </PhoneTabs>
      <RoomControls variant="phone" {...controls} />
    </div>
  )
}
