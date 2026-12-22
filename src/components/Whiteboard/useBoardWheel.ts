'use client'

import { type RefObject, useEffect } from 'react'

import { viewOf } from './board'
import type { BoardStore } from './boardStore'
import { pointAt, zoomAt } from './boardView'

/** Wheel or two fingers on a trackpad slide the board; with Ctrl, or a pinch, they zoom. */
export function useBoardWheel(ref: RefObject<SVGSVGElement | null>, store: BoardStore) {
  useEffect(() => {
    const svg = ref.current
    if (!svg) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const view = viewOf(store.get())
      const box = svg.getBoundingClientRect()
      const unit = view.w / Math.max(1, box.width)
      // Some mice report lines, not pixels
      const px = e.deltaMode === 1 ? 16 : 1
      const next =
        e.ctrlKey || e.metaKey
          ? zoomAt(
              view,
              Math.exp(-Math.max(-50, Math.min(50, e.deltaY * px)) / 100),
              pointAt(view, box, e),
            )
          : { x: view.x + e.deltaX * px * unit, y: view.y + e.deltaY * px * unit, w: view.w }
      store.edit([{ id: 'view', kind: 'view', ...next }])
    }
    // React's own wheel listener is passive: it could not stop the page from zooming
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [ref, store])
}
