'use client'

import { useLayoutEffect, useState } from 'react'

type Place = { left: number; top: number; width: number; height: number }

/**
 * Where the whiteboard's sheet is on the stage, or null while there is none. The teacher's
 * sheet sits below the tools and students' in the middle, so what lies over the board is
 * placed on the sheet, not on the stage, to cover the same part of it on every screen.
 */
export function useSheetPlace(stage: HTMLElement | null, sheet: HTMLElement | null): Place | null {
  const [place, setPlace] = useState<Place | null>(null)
  useLayoutEffect(() => {
    if (!stage || !sheet) return
    const measure = () => {
      const s = stage.getBoundingClientRect()
      const { left, top, width, height } = sheet.getBoundingClientRect()
      setPlace({ left: left - s.left, top: top - s.top, width, height })
    }
    measure()
    const observer = new ResizeObserver(measure)
    // The space around the sheet too: it can move without changing size (the tools wrap)
    for (const el of [sheet, sheet.parentElement]) if (el) observer.observe(el)
    return () => observer.disconnect()
  }, [stage, sheet])
  return sheet ? place : null
}
