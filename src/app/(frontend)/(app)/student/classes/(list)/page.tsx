import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { AutoRefresh } from '@/components/AutoRefresh'
import { DateGroups } from '@/components/DateGroups'
import { EmptyState } from '@/components/ui/EmptyState'
import { IconCalendar } from '@/components/ui/icons'
import { PageHeader } from '@/components/ui/PageHeader'
import { PageTabs } from '@/components/PageTabs'
import { getMyEnrollments } from '@/utilities/getMyEnrollments'
import { canJoinClass } from '@/utilities/canJoinClass'
import { isLongPast } from '@/utilities/isLongPast'
import { findClasses } from '@/utilities/findClasses'
import { findUpcomingClasses } from '@/utilities/findUpcomingClasses'
import { pickUpcoming } from '@/utilities/pickUpcoming'
import { isSoon } from '@/utilities/isSoon'
import { getPayloadClient } from '@/utilities/getPayloadClient'
import { requireStudent } from '@/utilities/requireStudent'
import { StudentClassRow } from '@/collections/Webinars/components/StudentClassRow'

export const metadata: Metadata = { title: 'My classes' }
export const dynamic = 'force-dynamic'

export default async function MyClassesPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>
}) {
  const { show } = await searchParams
  const past = show === 'past'
  const user = await requireStudent(past ? '/student/classes?show=past' : '/student/classes')
  const payload = await getPayloadClient()
  // Loads alongside the class list below
  const minePromise = getMyEnrollments(payload, user)
  const now = new Date().toISOString()

  let list
  if (past) {
    const [docs, mine] = await Promise.all([
      findClasses(payload, user, {
        where: {
          or: [
            // Cancelled classes live here (any date), never under "Coming up"
            { status: { in: ['ended', 'cancelled'] } },
            {
              and: [{ status: { equals: 'scheduled' } }, { startTime: { less_than: now } }],
            },
          ],
        },
        sort: '-startTime',
        limit: 200,
      }),
      minePromise,
    ])
    list = docs.filter((w) => canJoinClass(w, mine) && (w.status !== 'scheduled' || isLongPast(w)))
  } else {
    const [classes, mine] = await Promise.all([findUpcomingClasses(payload, user), minePromise])
    const upcoming = pickUpcoming(classes, mine)
    const live = upcoming.filter((w) => w.status === 'live')
    const rest = upcoming
      .filter((w) => w.status !== 'live')
      .sort((a, b) => (a.startTime < b.startTime ? -1 : 1))
    list = [...live, ...rest]
  }
  const soon = list.some((w) => isSoon(w))

  return (
    <>
      {!past && soon ? <AutoRefresh /> : null}
      <PageHeader title="My classes" />
      <PageTabs
        label="Which classes"
        items={[
          { href: '/student/classes', label: 'Upcoming', current: !past },
          { href: '/student/classes?show=past', label: 'Past', current: past },
        ]}
      />
      {list.length ? (
        <DateGroups
          past={past}
          items={list.map((w) => ({
            key: w.id,
            iso: w.startTime,
            live: w.status === 'live',
            node: (
              <StudentClassRow
                webinar={w}
                // A live row opens the class room directly
                href={w.status === 'live' ? `/live/${w.id}` : undefined}
                action={
                  w.status === 'live' ? (
                    <span className="btn btn-primary btn-sm">Join</span>
                  ) : undefined
                }
              />
            ),
          }))}
        />
      ) : (
        <EmptyState
          icon={<IconCalendar />}
          title={past ? 'No past classes yet' : 'No classes coming up'}
          action={
            past ? null : (
              <Link className="btn btn-secondary btn-sm" href="/student/browse">
                Browse classes
              </Link>
            )
          }
        >
          {past
            ? 'Classes you could join show up here after they end, with their recordings.'
            : 'Browse open classes and courses, or ask to join one that needs approval. The Join button opens when your teacher starts the class.'}
        </EmptyState>
      )}
    </>
  )
}
