'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React from 'react'

const links = [
  { href: '/student', label: 'Overview', exact: true },
  { href: '/student/classes', label: 'My classes' },
  { href: '/student/browse', label: 'Browse', also: '/student/courses' },
  { href: '/student/recordings', label: 'Recordings' },
  { href: '/student/attendance', label: 'Attendance' },
]

/** Student area links in the app header. */
export function StudentNav() {
  const path = usePathname() || ''
  return (
    <>
      {links.map((l) => {
        const active = l.exact
          ? path === l.href
          : path.startsWith(l.href) || (l.also ? path.startsWith(l.also) : false)
        return (
          <Link key={l.href} href={l.href} aria-current={active ? 'page' : undefined}>
            {l.label}
          </Link>
        )
      })}
    </>
  )
}
