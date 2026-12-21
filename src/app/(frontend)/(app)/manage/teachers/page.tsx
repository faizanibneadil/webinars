import type { Metadata } from 'next'
import React from 'react'
import { TeacherApproval } from '@/collections/Users/components/TeacherApproval'
import { LocalTime } from '@/components/LocalTime'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { IconCheck, IconInbox, IconUsers } from '@/components/ui/icons'
import { PageHeader } from '@/components/ui/PageHeader'
import { PageTabs } from '@/components/PageTabs'
import { getPayloadClient } from '@/utilities/getPayloadClient'
import { requireAdmin } from '@/utilities/requireAdmin'
import { countActiveHostedClasses } from '@/utilities/countActiveHostedClasses'
import { PersonCell } from '@/collections/Users/components/PersonCell'
import { DateCell } from '@/components/DateCell'

export const metadata: Metadata = { title: 'Teacher requests' }
export const dynamic = 'force-dynamic'

const TABS = [
  { key: 'pending', label: 'Waiting' },
  { key: 'approved', label: 'Teachers' },
  { key: 'rejected', label: 'Rejected or removed' },
] as const
type Tab = (typeof TABS)[number]['key']

const statusWhere = (tab: Tab) => ({
  and: [
    tab === 'rejected'
      ? { teacherStatus: { in: ['rejected', 'removed'] } }
      : { teacherStatus: { equals: tab } },
    { role: { not_equals: 'admin' } },
  ],
})

const EMPTY: Record<Tab, { title: string; body: string }> = {
  pending: {
    title: 'No one is waiting',
    body: 'People who sign up as a teacher, or students who ask for teacher access, show up here.',
  },
  approved: { title: 'No teachers yet', body: 'Approved teachers show up here.' },
  rejected: {
    title: 'Nothing here',
    body: 'Rejected requests and teachers whose access was removed show up here.',
  },
}

export default async function TeacherRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>
}) {
  const user = await requireAdmin('/manage/teachers')
  const { show } = await searchParams
  const tab: Tab = TABS.some((t) => t.key === show) ? (show as Tab) : 'pending'

  const payload = await getPayloadClient()
  const opts = { user, overrideAccess: false } as const
  const [res, ...counts] = await Promise.all([
    payload.find({
      collection: 'users',
      where: statusWhere(tab),
      // Waiting list: first come, first served (by the time they asked, which edits don't move)
      sort: tab === 'pending' ? ['teacherRequestedAt', 'createdAt'] : '-updatedAt',
      limit: 200,
      depth: 0,
      select: {
        name: true,
        username: true,
        role: true,
        teacherStatus: true,
        teacherRequestedAt: true,
        createdAt: true,
        updatedAt: true,
      },
      ...opts,
    }),
    // Tab counts. The current tab's count comes from the find above.
    ...TABS.filter((t) => t.key !== tab).map((t) =>
      payload.count({ collection: 'users', where: statusWhere(t.key), ...opts }),
    ),
  ])
  const countFor = (key: Tab) => {
    if (key === tab) return res.totalDocs
    const i = TABS.filter((t) => t.key !== tab).findIndex((t) => t.key === key)
    return counts[i]?.totalDocs ?? 0
  }

  const activeClasses =
    tab === 'approved' ? await countActiveHostedClasses(res.docs.map((u) => u.id)) : null
  const empty = EMPTY[tab]
  const dateLabel = tab === 'pending' ? 'Asked' : tab === 'approved' ? 'Updated' : 'Changed'

  return (
    <>
      <PageHeader
        title="Teacher requests"
        subtitle="Approved teachers can create courses and run live classes. Everyone else stays a student."
      />
      <PageTabs
        label="Filter teacher requests"
        items={TABS.map((t) => ({
          href: t.key === 'pending' ? '/manage/teachers' : `/manage/teachers?show=${t.key}`,
          label: t.label,
          count: countFor(t.key),
          current: tab === t.key,
        }))}
      />

      {res.docs.length ? (
        <div className="panel table-wrap admin-table-wrap">
          <table className="table admin-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col" className="col-wide">
                  Username
                </th>
                <th scope="col" className="col-wide">
                  {dateLabel}
                </th>
                <th scope="col" className="col-wide col-joined">
                  Joined
                </th>
                {tab === 'approved' ? (
                  <th scope="col" className="col-wide num">
                    Active classes
                  </th>
                ) : null}
                {tab === 'rejected' ? (
                  <th scope="col" className="col-wide">
                    Status
                  </th>
                ) : null}
                <th scope="col" className="col-actions">
                  <span className="admin-vh">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {res.docs.map((u) => {
                const when = tab === 'pending' ? u.teacherRequestedAt || u.createdAt : u.updatedAt
                return (
                  <tr key={u.id}>
                    <td>
                      <PersonCell
                        name={u.name}
                        username={u.username}
                        metaOnPhones
                        meta={
                          <>
                            @{u.username} · {dateLabel.toLowerCase()} <LocalTime iso={when} />
                            {u.teacherStatus === 'removed' ? ' · access removed' : ''}
                          </>
                        }
                      />
                    </td>
                    <td className="col-wide muted">@{u.username}</td>
                    <td className="col-wide">
                      <LocalTime iso={when} />
                    </td>
                    <td className="col-wide col-joined">
                      <DateCell iso={u.createdAt} />
                    </td>
                    {tab === 'approved' ? (
                      <td className="col-wide num">{activeClasses?.get(u.id) ?? 0}</td>
                    ) : null}
                    {tab === 'rejected' ? (
                      <td className="col-wide">
                        {u.teacherStatus === 'removed' ? (
                          <Badge>Access removed</Badge>
                        ) : (
                          <Badge tone="danger">Rejected</Badge>
                        )}
                      </td>
                    ) : null}
                    <td className="col-actions">
                      <TeacherApproval
                        id={u.id}
                        name={u.name || u.username}
                        status={u.teacherStatus}
                        role={u.role}
                        activeClasses={activeClasses?.get(u.id) ?? 0}
                        showReject
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          icon={
            tab === 'pending' ? <IconInbox /> : tab === 'approved' ? <IconUsers /> : <IconCheck />
          }
          title={empty.title}
        >
          {empty.body}
        </EmptyState>
      )}
    </>
  )
}
