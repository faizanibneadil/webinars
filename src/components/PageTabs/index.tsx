import Link from 'next/link'
import React from 'react'

export type TabItem = {
  href: string
  label: string
  /** Optional number after the label */
  count?: number
  current?: boolean
}

/** Underline link tabs (one page per tab, the current one gets aria-current="page"). */
export function PageTabs({ items, label }: { items: TabItem[]; label: string }) {
  return (
    <nav className="tabs" aria-label={label}>
      {items.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.current ? 'page' : undefined}>
          {t.label}
          {t.count != null ? <span className="tab-count">{t.count}</span> : null}
        </Link>
      ))}
    </nav>
  )
}
