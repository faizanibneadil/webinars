'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React from 'react'

const links = [
  { href: '/teacher', label: 'Overview', exact: true },
  { href: '/teacher/classes', label: 'Classes' },
  { href: '/teacher/courses', label: 'Courses' },
  { href: '/teacher/requests', label: 'Requests' },
]

/** Teacher area links in the app header. `pending` = enrollment requests waiting. */
export function TeacherNav({ pending = 0 }: { pending?: number }) {
  const path = usePathname() || ''
  return (
    <>
      {links.map((l) => {
        const active = l.exact ? path === l.href : path.startsWith(l.href)
        return (
          <Link key={l.href} href={l.href} aria-current={active ? 'page' : undefined}>
            {l.label}
            {l.href === '/teacher/requests' && pending > 0 ? (
              <span className="count" aria-label={`${pending} waiting`}>
                {pending}
              </span>
            ) : null}
          </Link>
        )
      })}
    </>
  )
}
