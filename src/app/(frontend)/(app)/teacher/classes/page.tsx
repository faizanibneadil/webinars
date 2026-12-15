import type { Metadata } from 'next'
import Link from 'next/link'
import type { Where } from 'payload'
import React from 'react'

import { ClassRow } from '@/components/teacher/ClassRow'
import { GateView } from '@/components/teacher/GateView'
import { IconLive } from '@/components/ui/icons'
import { checkIsAdmin } from '@/access'
import { getMyWebinars, getPeople, personLabel, relId, requireTeacher } from '@/lib/teacher'

export const metadata: Metadata = { title: 'Classes' }
export const dynamic = 'force-dynamic'

const TABS = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'drafts', label: 'Drafts' },
  { key: 'past', label: 'Past' },
  { key: 'cancelled', label: 'Cancelled' },
] as const
type Tab = (typeof TABS)[number]['key']

const filters: Record<Tab, { where: Where; sort: string; empty: string }> = {
  upcoming: {
    where: { status: { in: ['scheduled', 'live'] } },
    sort: 'startTime',
    empty: 'No upcoming classes. Plan one and schedule it.',
  },
  drafts: {
    where: { status: { equals: 'draft' } },
    sort: '-updatedAt',
    empty: 'No drafts. Drafts are classes students cannot see yet.',
  },
  past: {
    where: { status: { equals: 'ended' } },
    sort: '-startTime',
    empty: 'No finished classes yet.',
  },
  cancelled: {
    where: { status: { equals: 'cancelled' } },
    sort: '-startTime',
    empty: 'No cancelled classes.',
  },
}

export default async function ClassesPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>
}) {
  const gate = await requireTeacher('/teacher/classes')
  if (!gate.ok) return <GateView gate={gate} />
  const { show } = await searchParams
  const tab: Tab = TABS.some((t) => t.key === show) ? (show as Tab) : 'upcoming'
  const f = filters[tab]
  const classes = await getMyWebinars(gate.user, { extra: f.where, sort: f.sort })
  // Admins see every teacher's classes, so each row names its host
  const isAdmin = checkIsAdmin(gate.user)
  const hosts = isAdmin ? await getPeople(classes.map((w) => relId(w.host))) : null

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Classes</h1>
          <p>
            {isAdmin
              ? 'Every class in the school, from every teacher.'
              : 'Every class you host, co-host or run through a course.'}
          </p>
        </div>
        <Link className="btn btn-primary" href="/teacher/classes/new">
          New class
        </Link>
      </div>
      <nav className="tabs" aria-label="Filter classes">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === 'upcoming' ? '/teacher/classes' : `/teacher/classes?show=${t.key}`}
            aria-current={tab === t.key ? 'page' : undefined}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {classes.length ? (
        <ul className="rows">
          {classes.map((w) => (
            <ClassRow
              key={w.id}
              webinar={w}
              host={hosts ? personLabel(hosts.get(relId(w.host) ?? -1)) : undefined}
            />
          ))}
        </ul>
      ) : (
        <section className="panel empty">
          <IconLive />
          <p>{f.empty}</p>
        </section>
      )}
    </>
  )
}
