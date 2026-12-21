'use client'

import React from 'react'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

import { PanelBadge } from './PanelBadge'
import { type PanelId, panelInfo } from './panels'

/** Phone: the tabs under the stage (Chat, People, Hands...) and the open tab's body. */
export function PhoneTabs({
  panels,
  current,
  presenter,
  waiting,
  onSelect,
  children,
}: {
  panels: PanelId[]
  current: PanelId
  presenter: boolean
  waiting: number
  onSelect: (id: PanelId) => void
  /** The open tab's body */
  children: React.ReactNode
}) {
  return (
    <Tabs
      value={current}
      onValueChange={(v) => onSelect(v as PanelId)}
      className="flex min-h-0 flex-1 flex-col gap-0 overflow-hidden rounded-t-2xl bg-background text-foreground landscape:row-span-2 landscape:my-2 landscape:mr-2 landscape:rounded-2xl"
    >
      <TabsList
        variant="line"
        aria-label="Class panels"
        className="h-14! w-full shrink-0 gap-0 rounded-none border-b border-border px-1"
      >
        {panels.map((id) => {
          const { label, Icon } = panelInfo[id]
          return (
            <TabsTrigger
              key={id}
              value={id}
              className="h-full min-w-0 flex-1 flex-col gap-0.5 px-1 text-xs after:bottom-[-1px]! data-active:font-semibold data-active:after:bg-board"
            >
              <span className="relative">
                <Icon className="size-5" aria-hidden />
                <PanelBadge
                  id={id}
                  open={current === id}
                  presenter={presenter}
                  waiting={waiting}
                  placement="beside"
                />
              </span>
              <span className="max-w-full truncate">{label}</span>
            </TabsTrigger>
          )
        })}
      </TabsList>
      <TabsContent value={current} className="flex min-h-0 flex-col">
        {children}
      </TabsContent>
    </Tabs>
  )
}
