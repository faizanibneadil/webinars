import Link from 'next/link'
import React from 'react'

type Props = {
  label: string
  value: React.ReactNode
  /** Small line under the value (e.g. "+3 this week") */
  note?: React.ReactNode
  /** Makes the note a link */
  href?: string
}

/** One number with a label. Put several in <StatGrid>. */
export function StatTile({ label, value, note, href }: Props) {
  return (
    <li className="stat-tile">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {note ? (
        href ? (
          <Link className="stat-note" href={href}>
            {note}
          </Link>
        ) : (
          <span className="stat-note">{note}</span>
        )
      ) : null}
    </li>
  )
}

/** 4-up grid of StatTiles (2-up below 900 px). */
export const StatGrid = ({
  children,
  label,
}: {
  children: React.ReactNode
  /** Accessible name of the list, e.g. "School at a glance" */
  label?: string
}) => (
  <ul className="stat-grid" aria-label={label}>
    {children}
  </ul>
)
