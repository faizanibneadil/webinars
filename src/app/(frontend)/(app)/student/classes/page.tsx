import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { AutoRefresh } from '@/components/student/AutoRefresh'
import { StudentClassRow } from '@/components/student/parts'
import { IconCalendar } from '@/components/ui/icons'
import { getPayloadClient, requireStudent } from '@/lib/student'
import {
  canJoinClass,
  findClasses,
  findMyUpcoming,
  getMyEnrollments,
  isLongPast,
  isSoon,
} from '@/lib/studentData'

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
  const mine = await getMyEnrollments(payload, user)
  const now = new Date().toISOString()

  let list
  if (past) {
    const docs = await findClasses(payload, user, {
      where: {
        or: [
          { status: { equals: 'ended' } },
          {
            and: [
              { status: { in: ['scheduled', 'cancelled'] } },
              { startTime: { less_than: now } },
            ],
          },
        ],
      },
      sort: '-startTime',
      limit: 200,
    })
    list = docs.filter((w) => canJoinClass(w, mine) && (w.status !== 'scheduled' || isLongPast(w)))
  } else {
    const [upcoming, cancelled] = await Promise.all([
      findMyUpcoming(payload, user, mine),
      findClasses(payload, user, {
        where: { and: [{ status: { equals: 'cancelled' } }, { startTime: { greater_than: now } }] },
        limit: 50,
      }),
    ])
    const live = upcoming.filter((w) => w.status === 'live')
    const rest = [
      ...upcoming.filter((w) => w.status !== 'live'),
      ...cancelled.filter((w) => canJoinClass(w, mine)),
    ].sort((a, b) => (a.startTime < b.startTime ? -1 : 1))
    list = [...live, ...rest]
  }
  const soon = list.some((w) => isSoon(w))

  return (
    <>
      {!past && soon ? <AutoRefresh /> : null}
      <div className="page-head">
        <div>
          <h1>My classes</h1>
          <p>Classes you can join. The Join button opens when your teacher starts the class.</p>
        </div>
      </div>
      <nav className="tabs" aria-label="Which classes">
        <Link href="/student/classes" aria-current={!past ? 'page' : undefined}>
          Coming up
        </Link>
        <Link href="/student/classes?show=past" aria-current={past ? 'page' : undefined}>
          Past
        </Link>
      </nav>
      {list.length ? (
        <ul className="rows">
          {list.map((w) => (
            <StudentClassRow
              key={w.id}
              webinar={w}
              href={w.status === 'live' ? `/live/${w.id}` : undefined}
              side={
                w.status === 'live' ? (
                  <span className="btn btn-primary btn-sm">Join class</span>
                ) : undefined
              }
            />
          ))}
        </ul>
      ) : (
        <section className="panel empty">
          <IconCalendar />
          <h2 style={{ fontSize: '1.25rem' }}>
            {past ? 'No past classes yet' : 'No classes coming up'}
          </h2>
          <p>
            {past
              ? 'Classes you could join show up here after they end, with their recordings.'
              : 'Browse open classes and courses, or ask to join one that needs approval.'}
          </p>
          {past ? null : (
            <Link className="btn btn-dark" href="/student/browse">
              Browse classes
            </Link>
          )}
        </section>
      )}
    </>
  )
}
