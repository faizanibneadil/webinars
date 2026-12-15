'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React from 'react'

import { type Badges, bottomNavFor, isActive, type NavRole } from './nav'
import { NavCount } from './NavCount'
import { NavIcon } from './NavIcon'

/** Bottom tab bar below 1024 px (4-5 items). */
export function BottomNav({ role, badges }: { role: NavRole; badges: Badges }) {
  const path = usePathname() || ''
  const items = bottomNavFor(role, path)
  // Only the most specific match is current (e.g. /teacher/classes is not also "Home")
  const current = items
    .filter((i) => isActive(i, path))
    .sort((a, b) => b.href.length - a.href.length)[0]
  return (
    <nav className="app-tabbar" aria-label="Main">
      {items.map((item) => (
        <Link
          key={item.href + item.label}
          href={item.href}
          className="tab-item"
          aria-current={item === current ? 'page' : undefined}
        >
          <span className="tab-icon">
            <NavIcon name={item.icon} />
            <NavCount n={item.badge ? badges[item.badge] : 0} />
          </span>
          <span className="tab-label">{item.short ?? item.label}</span>
        </Link>
      ))}
    </nav>
  )
}
