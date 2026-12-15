import Link from 'next/link'
import React from 'react'

import { IconArrowLeft } from './icons'

type Props = {
  title: React.ReactNode
  subtitle?: React.ReactNode
  /** Back link shown above the title */
  back?: { href: string; label: string }
  /** Buttons on the right (at most one primary) */
  actions?: React.ReactNode
  /** Shown inline after the title, e.g. <StatusPill /> */
  badge?: React.ReactNode
}

/** Page title row: optional back link, title (+ badge), subtitle and actions. */
export function PageHeader({ title, subtitle, back, actions, badge }: Props) {
  return (
    <header className="page-head">
      <div>
        {back ? (
          <Link className="back-link" href={back.href}>
            <IconArrowLeft />
            {back.label}
          </Link>
        ) : null}
        <div className="page-title-row">
          <h1>{title}</h1>
          {badge}
        </div>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {actions ? <div className="actions">{actions}</div> : null}
    </header>
  )
}
