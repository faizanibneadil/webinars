'use client'

import React, { useSyncExternalStore } from 'react'

export type DatedItem = { key: string | number; iso: string; live?: boolean; node: React.ReactNode }

const noop = () => () => {}
const DAY = 86_400_000

/** Midnight of the day `d` falls on, in the viewer's zone (or UTC on the server). */
const dayStart = (d: Date, utc: boolean) =>
  utc
    ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
    : new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

function upcomingLabel(d: Date, today: number, utc: boolean) {
  const days = Math.round((dayStart(d, utc) - today) / DAY)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days < 7) return 'This week'
  return 'Later'
}

function pastLabel(d: Date, utc: boolean) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'long',
    year: 'numeric',
    timeZone: utc ? 'UTC' : undefined,
  }).format(d)
}

/**
 * A class list split under day headers (Today, Tomorrow, This week, Later; or by month for
 * past classes). Groups use the viewer's time zone. The server has no zone, so the first
 * render groups in UTC and the browser regroups right after hydration.
 */
export function DateGroups({ items, past = false }: { items: DatedItem[]; past?: boolean }) {
  const inBrowser = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  )
  const utc = !inBrowser
  const today = dayStart(new Date(), utc)

  const groups: { label: string; items: DatedItem[] }[] = []
  for (const item of items) {
    const label = item.live
      ? 'Live now'
      : past
        ? pastLabel(new Date(item.iso), utc)
        : upcomingLabel(new Date(item.iso), today, utc)
    const last = groups[groups.length - 1]
    if (last && last.label === label) last.items.push(item)
    else groups.push({ label, items: [item] })
  }

  return (
    <div className="date-groups">
      {groups.map((g) => (
        <section key={g.label} aria-label={g.label}>
          <h2 className="date-group-title">{g.label}</h2>
          <ul className="rows">
            {g.items.map((i) => (
              <React.Fragment key={i.key}>{i.node}</React.Fragment>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
