import React from 'react'

import { LocalTime } from '@/components/teacher/LocalTime'
import { Badge } from '@/components/ui/Badge'

/** Two letters for the avatar: first and last word, or the first two letters of one word. */
export const initials = (name: string) => {
  // Letters only ("Student 3" -> "ST"); digits only when the name has no letters at all
  const lettersOnly = name.replace(/[^\p{L}\s]/gu, ' ').trim()
  const parts = (lettersOnly || name.replace(/[^\p{N}\s]/gu, ' '))
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  const letters =
    parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? '?').slice(0, 2)
  return letters.toUpperCase()
}

/**
 * Name cell of the admin tables: 28 px initials avatar, name, optional "You" badge.
 * `meta` is a second line; with `metaOnPhones` it shows only below 640 px, where a table
 * hides its other columns.
 */
export function PersonCell({
  name,
  username,
  isYou,
  meta,
  metaOnPhones,
}: {
  name?: string | null
  username: string
  isYou?: boolean
  meta?: React.ReactNode
  metaOnPhones?: boolean
}) {
  const label = name || username
  return (
    <div className="admin-person">
      <span className="admin-person-avatar" aria-hidden>
        {initials(label)}
      </span>
      <div className="admin-person-text">
        <span className="admin-person-name">
          <span className="admin-person-label">{label}</span>
          {isYou ? <Badge tone="brand">You</Badge> : null}
        </span>
        {meta ? (
          <span className={`admin-person-meta${metaOnPhones ? ' on-phones' : ''}`}>{meta}</span>
        ) : null}
      </div>
    </div>
  )
}

/** "Joined 3 Dec 2026" style date in a table cell. */
export const DateCell = ({ iso }: { iso?: string | null }) => (
  <LocalTime iso={iso} mode="date" fallback="Not set" />
)
