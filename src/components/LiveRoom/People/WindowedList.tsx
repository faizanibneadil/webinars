'use client'

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { panelStyles } from '../panelStyles'
import type { Person } from '../people'

/** Rows drawn above and below the visible part of a long list. */
const OVERSCAN = 8

/**
 * A long list drawn in a window: only the rows in view (plus a few) are in the DOM. Rows have
 * one fixed height (measured from the first row); the list keeps its full height with padding,
 * so the panel's scrollbar stays right. No dependency: it listens to the panel's own scroll.
 */
export function WindowedList({
  items,
  render,
}: {
  items: Person[]
  render: (p: Person) => React.ReactNode
}) {
  const ref = useRef<HTMLUListElement>(null)
  const [rowH, setRowH] = useState(0)
  const [range, setRange] = useState({ from: 0, to: 40 })
  const updateRef = useRef<() => void>(() => undefined)

  // Measure one row (row height + the list's gap)
  useLayoutEffect(() => {
    const ul = ref.current
    if (!ul || rowH) return
    const rows = ul.children
    if (rows.length >= 2) {
      const a = rows[0] as HTMLElement
      const b = rows[1] as HTMLElement
      const h = b.offsetTop - a.offsetTop
      if (h > 0) setRowH(h)
    }
  }, [items.length, rowH])

  useEffect(() => {
    const ul = ref.current
    if (!ul || !rowH) return
    let scroller: HTMLElement | null = ul.parentElement
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY))
      scroller = scroller.parentElement
    const box = scroller ?? document.documentElement
    let frame = 0
    const update = () => {
      frame = 0
      const top = ul.getBoundingClientRect().top - box.getBoundingClientRect().top
      const first = Math.floor(Math.max(0, -top) / rowH)
      const visible = Math.ceil(box.clientHeight / rowH)
      const from = Math.max(0, first - OVERSCAN)
      const to = first + visible + OVERSCAN
      setRange((r) => (r.from === from && r.to === to ? r : { from, to }))
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    updateRef.current = onScroll
    update()
    box.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      box.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (frame) cancelAnimationFrame(frame)
      updateRef.current = () => undefined
    }
  }, [rowH])

  // The list moves when the sections above it grow or shrink: recompute the window
  useLayoutEffect(() => updateRef.current(), [items])

  // Until a row is measured, draw the first rows only
  const from = rowH ? Math.min(range.from, items.length) : 0
  const to = rowH ? Math.min(range.to, items.length) : Math.min(items.length, 40)
  const style = rowH
    ? { paddingTop: from * rowH, paddingBottom: Math.max(0, (items.length - to) * rowH) }
    : undefined
  return (
    <ul className={panelStyles.list} ref={ref} style={style}>
      {items.slice(from, to).map(render)}
    </ul>
  )
}
