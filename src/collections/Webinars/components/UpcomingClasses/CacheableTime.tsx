'use client'

import { useSyncExternalStore } from 'react'

type Format = 'day' | 'date' | 'time'

const options: Record<Format, Intl.DateTimeFormatOptions> = {
  day: { weekday: 'short' },
  date: { day: 'numeric', month: 'short' },
  time: { hour: 'numeric', minute: '2-digit' },
}

const format = (iso: string, f: Format, timeZone?: string) =>
  new Intl.DateTimeFormat('en-GB', {
    ...options[f],
    ...(timeZone ? { timeZone } : {}),
    ...(f === 'time' ? { hour12: true } : {}),
  }).format(new Date(iso))

const noop = () => () => {}

/**
 * A class time. The static HTML shows it in UTC (with "UTC" after the time); in the browser
 * it switches to the visitor's own time zone, so the page itself can stay cached.
 */
export function CacheableTime({ iso, format: f }: { iso: string; format: Format }) {
  const inBrowser = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  )
  const text = inBrowser ? format(iso, f) : format(iso, f, 'UTC') + (f === 'time' ? ' UTC' : '')
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {text}
    </time>
  )
}
