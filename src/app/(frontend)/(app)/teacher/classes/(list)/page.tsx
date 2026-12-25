import type { Metadata } from 'next'
import Link from 'next/link'
import type { Where } from 'payload'
import React from 'react'

import { ClassRow } from '@/collections/Webinars/components/ClassRow'
import { GateView } from '@/components/GateView'
import { EmptyState } from '@/components/ui/EmptyState'
import { IconLive, IconSearch } from '@/components/ui/icons'
import { PageHeader } from '@/components/ui/PageHeader'
import { checkIsAdmin } from '@/access/utilities'
import { requireTeacher } from '@/utilities/requireTeacher'
import { parseRelId } from '@/utilities/parseRelId'
import { getMyWebinars } from '@/utilities/getMyWebinars'
import { getPeople } from '@/utilities/getPeople'
import { personLabel } from '@/utilities/personLabel'
import { isUpcoming } from '@/utilities/isUpcoming'
import { pastWhere } from '@/utilities/pastWhere'
import { upcomingWhere } from '@/utilities/upcomingWhere'

export const metadata: Metadata = { title: 'Classes' }
export const dynamic = 'force-dynamic'

const TABS = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'drafts', label: 'Drafts' },
  { key: 'past', label: 'Past' },
  { key: 'cancelled', label: 'Cancelled' },
] as const
type Tab = (typeof TABS)[number]['key']

const filters: Record<Tab, { where: () => Where; sort: string; empty: string }> = {
  upcoming: {
    where: upcomingWhere,
    sort: 'startTime',
    empty: 'No upcoming classes. Plan one and schedule it.',
  },
  drafts: {
    where: () => ({ status: { equals: 'draft' } }),
    sort: '-updatedAt',
    empty: 'No drafts. Drafts are classes students cannot see yet.',
  },
  past: {
    where: pastWhere,
    sort: '-startTime',
    empty: 'No finished or missed classes yet.',
  },
  cancelled: {
    where: () => ({ status: { equals: 'cancelled' } }),
    sort: '-startTime',
    empty: 'No cancelled classes.',
  },
}

export default async function ClassesPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; q?: string }>
}) {
  const gate = await requireTeacher('/teacher/classes')
  if (!gate.ok) return <GateView gate={gate} />
  const { show, q: rawQ } = await searchParams
  const tab: Tab = TABS.some((t) => t.key === show) ? (show as Tab) : 'upcoming'
  const f = filters[tab]
  const q = (rawQ ?? '').trim().slice(0, 100)
  const found = await getMyWebinars(gate.user, {
    extra: q ? { and: [f.where(), { title: { like: q } }] } : f.where(),
    sort: f.sort,
  })
  // A class nobody started moves from Upcoming to Past once its time is long over
  const classes =
    tab === 'upcoming'
      ? found.filter(isUpcoming)
      : tab === 'past'
        ? found.filter((w) => !isUpcoming(w))
        : found
  // Admins see every teacher's classes, so each row names its host
  const isAdmin = checkIsAdmin(gate.user)
  const hosts = isAdmin ? await getPeople(classes.map((w) => parseRelId(w.host))) : null

  return (
    <>
      <PageHeader
        title="Classes"
        subtitle={
          isAdmin
            ? 'Every class in the school, from every teacher.'
            : 'Every class you host, co-host or run through a course.'
        }
        actions={
          <Link className="btn btn-primary" href="/teacher/classes/new">
            New class
          </Link>
        }
      />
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
      <form className="toolbar" action="/teacher/classes" role="search">
        {tab !== 'upcoming' ? <input type="hidden" name="show" value={tab} /> : null}
        <label className="search">
          <IconSearch />
          <span className="visually-hidden">Search classes by title</span>
          <input
            className="input"
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Search by title"
          />
        </label>
        {q ? (
          <Link
            className="btn btn-quiet btn-sm"
            href={tab === 'upcoming' ? '/teacher/classes' : `/teacher/classes?show=${tab}`}
          >
            Clear
          </Link>
        ) : null}
      </form>
      {classes.length ? (
        <ul className="rows">
          {classes.map((w) => (
            <ClassRow
              key={w.id}
              webinar={w}
              host={hosts ? personLabel(hosts.get(parseRelId(w.host) ?? -1)) : undefined}
            />
          ))}
        </ul>
      ) : (
        <EmptyState icon={<IconLive />} title={q ? 'No classes found' : 'No classes here'}>
          {q ? `No class title matches \u201c${q}\u201d in this list.` : f.empty}
        </EmptyState>
      )}
    </>
  )
}
