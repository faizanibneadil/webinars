'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React from 'react'

import { TeacherNav } from '../teacher/TeacherNav'

const links = [
  { href: '/manage', label: 'Overview', exact: true },
  { href: '/manage/teachers', label: 'Teacher requests' },
  { href: '/manage/people', label: 'People' },
]

/**
 * Admin links in the app header. Admins can also teach: on /teacher pages they get the
 * teacher links plus one link back to the admin area.
 */
export function AdminNav({
  teacherRequests = 0,
  enrollmentRequests = 0,
}: {
  teacherRequests?: number
  enrollmentRequests?: number
}) {
  const path = usePathname() || ''
  if (path.startsWith('/teacher')) {
    return (
      <>
        <Link href="/manage">Admin</Link>
        <TeacherNav pending={enrollmentRequests} />
      </>
    )
  }
  return (
    <>
      {links.map((l) => {
        const active = l.exact ? path === l.href : path.startsWith(l.href)
        return (
          <Link key={l.href} href={l.href} aria-current={active ? 'page' : undefined}>
            {l.label}
            {l.href === '/manage/teachers' && teacherRequests > 0 ? (
              <span className="count" aria-label={`${teacherRequests} waiting`}>
                {teacherRequests}
              </span>
            ) : null}
          </Link>
        )
      })}
      <Link href="/teacher">Teaching</Link>
    </>
  )
}
