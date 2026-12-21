'use client'

import React, { useCallback, useEffect } from 'react'

import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'

import { RoomControls, type RoomControlsProps } from '../Controls'
import { IconRail, railButtonId } from './IconRail'
import { type PanelId, panelInfo } from './panels'
import { SidePanel } from './SidePanel'

/**
 * Laptop (1024 px and up): no header or footer. The stage takes all free space with the
 * floating bar under it; an open panel sits beside the rail, split from the stage by a drag
 * handle; the icon rail is at the far right. Esc anywhere in the room closes the panel.
 */
export function DesktopLayout({
  stage,
  controls,
  panels,
  panel,
  presenter,
  waiting,
  onTogglePanel,
  onClosePanel,
  children,
}: {
  stage: React.ReactNode
  controls: RoomControlsProps
  panels: PanelId[]
  panel: PanelId | null
  presenter: boolean
  waiting: number
  onTogglePanel: (id: PanelId) => void
  onClosePanel: () => void
  /** The open panel's body */
  children: React.ReactNode
}) {
  // The panel's content goes away, so focus returns to its rail button instead of the page
  const close = useCallback(() => {
    if (panel) document.getElementById(railButtonId(panel))?.focus()
    onClosePanel()
  }, [panel, onClosePanel])
  // On the whole page, as focus is often on nothing after a click. An open dialog (End class)
  // takes the Esc for itself.
  useEffect(() => {
    if (!panel) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[role="dialog"]'))
        return
      close()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [panel, close])
  return (
    <div className="flex h-dvh overflow-hidden bg-board p-2 pr-0 text-chalk">
      <ResizablePanelGroup className="min-w-0 flex-1">
        <ResizablePanel id="stage" minSize="50%">
          <section aria-label="Stage" className="flex h-full min-w-0 flex-col pb-1">
            {stage}
            <RoomControls variant="floating" {...controls} />
          </section>
        </ResizablePanel>
        {panel ? (
          <>
            <ResizableHandle
              aria-label="Resize panel"
              className="mx-0.5 w-2 bg-transparent after:w-2 hover:bg-board-line/60 focus-visible:bg-board-line focus-visible:ring-marigold"
              withHandle
            />
            <ResizablePanel id="side-panel" defaultSize={360} minSize={280} maxSize="50%">
              <SidePanel title={panelInfo[panel].title} onClose={close}>
                {children}
              </SidePanel>
            </ResizablePanel>
          </>
        ) : null}
      </ResizablePanelGroup>
      <IconRail
        panels={panels}
        open={panel}
        presenter={presenter}
        waiting={waiting}
        onToggle={onTogglePanel}
      />
    </div>
  )
}
