import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { TeacherApproval } from '@/components/admin/TeacherApproval'
import { LocalTime } from '@/components/teacher/LocalTime'
import { IconCheck } from '@/components/ui/icons'
import { countActiveHostedClasses, requireAdmin } from '@/lib/admin'
import { getPayloadClient } from '@/lib/teacher'

export const metadata: Metadata = { title: 'Teacher requests' }
export const dynamic = 'force-dynamic'

const TABS = [
  { key: 'pending', label: 'Waiting' },
  { key: 'approved', label: 'Teachers' },
  { key: 'rejected', label: 'Rejected or removed' },
] as const
type Tab = (typeof TABS)[number]['key']

export default async function TeacherRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>
}) {
  const user = await requireAdmin('/manage/teachers')
  const { show } = await searchParams
  const tab: Tab = TABS.some((t) => t.key === show) ? (show as Tab) : 'pending'

  const payload = await getPayloadClient()
  const res = await payload.find({
    collection: 'users',
    where: {
      and: [
        tab === 'rejected'
          ? { teacherStatus: { in: ['rejected', 'removed'] } }
          : { teacherStatus: { equals: tab } },
        { role: { not_equals: 'admin' } },
      ],
    },
    // Waiting list: first come, first served (by the time they asked, which edits don't move)
    sort: tab === 'pending' ? ['teacherRequestedAt', 'createdAt'] : '-updatedAt',
    limit: 200,
    depth: 0,
    user,
    overrideAccess: false,
  })

  const activeClasses =
    tab === 'approved' ? await countActiveHostedClasses(res.docs.map((u) => u.id)) : null

  const empty =
    tab === 'pending'
      ? 'No one is waiting. People who sign up as a teacher, or students who ask for teacher access, show up here.'
      : tab === 'approved'
        ? 'No approved teachers yet.'
        : 'No rejected requests and no removed teachers.'

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Teacher requests</h1>
          <p>
            Approved teachers can create courses and run live classes. Everyone else stays a
            student.
          </p>
        </div>
      </div>
      <nav className="tabs" aria-label="Filter teacher requests">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === 'pending' ? '/manage/teachers' : `/manage/teachers?show=${t.key}`}
            aria-current={tab === t.key ? 'page' : undefined}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {res.docs.length ? (
        <ul className="rows">
          {res.docs.map((u) => (
            <li key={u.id} className="row no-thumb">
              <div>
                <h3>{u.name || u.username}</h3>
                <p className="meta">
                  @{u.username} ·{' '}
                  {tab === 'pending' ? (
                    <>
                      asked <LocalTime iso={u.teacherRequestedAt || u.createdAt} />
                    </>
                  ) : (
                    <>
                      {u.teacherStatus === 'removed' ? 'access removed' : 'updated'}{' '}
                      <LocalTime iso={u.updatedAt} />
                    </>
                  )}{' '}
                  · joined <LocalTime iso={u.createdAt} />
                </p>
              </div>
              <div className="side">
                <TeacherApproval
                  id={u.id}
                  status={u.teacherStatus}
                  role={u.role}
                  activeClasses={activeClasses?.get(u.id) ?? 0}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <section className="panel empty">
          <IconCheck />
          <p>{empty}</p>
        </section>
      )}
    </>
  )
}
