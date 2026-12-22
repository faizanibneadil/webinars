'use client'

import { useEffect, useRef, useState } from 'react'

import type { BoardView } from './boardItems'

/** A little longer than the gap between two class messages, so a pan has no stops in it */
const GLIDE_MS = 350

/** The teacher's view as a student sees it: glides to each new place instead of jumping. */
export function useSmoothView(target: BoardView): BoardView {
  const [view, setView] = useState(target)
  const now = useRef(target)
  useEffect(() => {
    const from = now.current
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()
    let frame = requestAnimationFrame(function step(time) {
      const t = still ? 1 : Math.min(1, Math.max(0, (time - start) / GLIDE_MS))
      const at = (a: number, b: number) => a + (b - a) * t
      const next = { x: at(from.x, target.x), y: at(from.y, target.y), w: at(from.w, target.w) }
      now.current = next
      setView(next)
      if (t < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [target])
  return view
}
