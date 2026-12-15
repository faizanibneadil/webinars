'use client'

import React, { useSyncExternalStore } from 'react'

const noop = () => () => {}

/**
 * Month over day (e.g. DEC / 16) in the viewer's time zone. The server renders an empty
 * tile of the same size, so there is no layout shift when the browser fills it in.
 */
export function DateBlock({ iso, live = false }: { iso?: string | null; live?: boolean }) {
  const inBrowser = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  )
  const d = iso ? new Date(iso) : null
  const valid = d && !Number.isNaN(d.getTime())
  const month =
    inBrowser && valid ? new Intl.DateTimeFormat(undefined, { month: 'short' }).format(d) : ''
  const day = inBrowser && valid ? String(d.getDate()) : ''
  return (
    <span className={`date-block${live ? ' is-live' : ''}`} aria-hidden>
      <span className="month">{live ? 'Live' : month || ' '}</span>
      <span className="day">{day || ' '}</span>
    </span>
  )
}
