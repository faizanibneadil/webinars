import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { EnrollmentActions } from '@/collections/Enrollments/components/EnrollmentActions'
import { GateView } from '@/components/GateView'
import { LocalTime } from '@/components/LocalTime'
import { StatusPill } from '@/components/StatusPill'
import { EmptyState } from '@/components/ui/EmptyState'
import { IconInbox } from '@/components/ui/icons'
import { PageHeader } from '@/components/ui/PageHeader'
import { getRequest } from '@/lib/request'
import { activeEnrollmentWhere } from '@/utilities/activeEnrollmentWhere'
import { requireTeacher } from '@/utilities/requireTeacher'
import { getPayloadClient } from '@/utilities/getPayloadClient'
import { parseRelId } from '@/utilities/parseRelId'
import { getPeople } from '@/utilities/getPeople'
import { personLabel } from '@/utilities/personLabel'

export const metadata: Metadata = { title: 'Enrollment requests' }
export const dynamic = 'force-dynamic'

const TABS = [
  { key: 'pending', label: 'Waiting' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
] as const
type Tab = (typeof TABS)[number]['key']

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>
}) {
  const gate = await requireTeacher('/teacher/requests')
  if (!gate.ok) return <GateView gate={gate} />
  const { user } = gate
  const { show } = await searchParams
  const tab: Tab = TABS.some((t) => t.key === show) ? (show as Tab) : 'pending'

  const payload = await getPayloadClient()
  const req = await getRequest(user)
  const res = await payload.find({
    collection: 'enrollments',
    // Leave out this user's own requests as a student
    where: {
      and: [
        { status: { equals: tab } },
        { student: { not_equals: user.id } },
        activeEnrollmentWhere(user),
      ],
    },
    sort: tab === 'pending' ? 'createdAt' : '-updatedAt',
    limit: 200,
    depth: 1,
    pagination: false,
    req,
    overrideAccess: false,
  })
  const people = await getPeople(res.docs.map((e) => parseRelId(e.student)))

  return (
    <>
      <PageHeader
        title="Enrollment requests"
        subtitle="Students asking to join your courses and classes that need approval."
      />
      <nav className="tabs" aria-label="Filter requests">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === 'pending' ? '/teacher/requests' : `/teacher/requests?show=${t.key}`}
            aria-current={tab === t.key ? 'page' : undefined}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {res.docs.length ? (
        <ul className="rows">
          {res.docs.map((e) => {
            const target =
              e.course && typeof e.course === 'object'
                ? { href: `/teacher/courses/${e.course.id}`, title: e.course.title, kind: 'Course' }
                : e.webinar && typeof e.webinar === 'object'
                  ? {
                      href: `/teacher/classes/${e.webinar.id}`,
                      title: e.webinar.title,
                      kind: 'Class',
                    }
                  : null
            return (
              <li key={e.id} className="row no-thumb request-row">
                <div>
                  <h3>{personLabel(people.get(parseRelId(e.student) ?? -1))}</h3>
                  <p className="meta">
                    {target ? (
                      <>
                        {target.kind}:{' '}
                        <Link className="link" href={target.href}>
                          {target.title}
                        </Link>
                      </>
                    ) : (
                      'Unknown class'
                    )}
                    {' · '}asked <LocalTime iso={e.createdAt} />
                  </p>
                </div>
                <div className="side">
                  {tab !== 'pending' ? <StatusPill status={e.status} /> : null}
                  <EnrollmentActions id={e.id} status={e.status} />
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        <EmptyState
          icon={<IconInbox />}
          title={tab === 'pending' ? 'No one is waiting' : 'Nothing here yet'}
        >
          {tab === 'pending'
            ? 'Requests show up here when a class or course is set to \u201cStudents I approve\u201d.'
            : tab === 'approved'
              ? 'Students you approve are listed here.'
              : 'Requests you reject are listed here.'}
        </EmptyState>
      )}
    </>
  )
}
