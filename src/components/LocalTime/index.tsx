'use client'

import React, { useSyncExternalStore } from 'react'

type Props = { iso?: string | null; mode?: 'datetime' | 'date' | 'time'; fallback?: string }

const formats: Record<NonNullable<Props['mode']>, Intl.DateTimeFormatOptions> = {
  datetime: {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  },
  date: { day: 'numeric', month: 'short', year: 'numeric' },
  time: { hour: 'numeric', minute: '2-digit' },
}

const noop = () => () => {}

/** Shows a time in the viewer's own time zone (the server renders in UTC, so text waits for the browser). */
export function LocalTime({ iso, mode = 'datetime', fallback = '' }: Props) {
  const inBrowser = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  )
  if (!iso) return <>{fallback}</>
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return <>{fallback}</>
  let text = '\u00a0'
  if (inBrowser) {
    const opts = { ...formats[mode] }
    if (mode === 'datetime' && d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric'
    text = new Intl.DateTimeFormat(undefined, opts).format(d)
  }
  return <time dateTime={iso}>{text}</time>
}
