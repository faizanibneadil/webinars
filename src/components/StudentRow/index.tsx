import React from 'react'
import Link from 'next/link'

import { IconChevronRight } from '@/components/ui/icons'

/**
 * One list row: a date block (or real thumbnail) on the left, title and one meta line, and a
 * trailing badge or action. On phones the badge moves next to the meta line so the row stays
 * one compact line instead of wrapping its side column underneath.
 */
export function StudentRow({
  href,
  lead,
  title,
  meta,
  badge,
  action,
  locked = false,
}: {
  href?: string
  lead?: React.ReactNode
  title: React.ReactNode
  meta?: React.ReactNode
  /** Status badge: trailing on desktop, inline after the meta on phones */
  badge?: React.ReactNode
  /** Trailing action (btn-sm), shown on every width */
  action?: React.ReactNode
  /** Dimmed row (course class the student can't open yet) */
  locked?: boolean
}) {
  const className = `row srow${lead ? '' : ' no-lead'}${href ? ' row-link' : ''}${locked ? ' is-locked' : ''}`
  const body = (
    <>
      {lead}
      <div className="srow-body">
        <h3>{title}</h3>
        {meta || badge ? (
          <p className="meta">
            <span className="srow-meta">{meta}</span>
            {badge ? <span className="srow-badge-inline">{badge}</span> : null}
          </p>
        ) : null}
      </div>
      <div className="side">
        {badge ? <span className="srow-badge-side">{badge}</span> : null}
        {action}
        {href && !action && !badge ? <IconChevronRight className="srow-chevron" /> : null}
      </div>
    </>
  )
  return (
    <li>
      {href ? (
        <Link className={className} href={href}>
          {body}
        </Link>
      ) : (
        <div className={className}>{body}</div>
      )}
    </li>
  )
}
