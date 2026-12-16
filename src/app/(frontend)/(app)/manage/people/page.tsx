import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { Where } from 'payload'
import React from 'react'

import { DateCell, PersonCell } from '@/components/admin/PersonCell'
import { TeacherApproval } from '@/components/admin/TeacherApproval'
import { Badge, type BadgeTone } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { IconSearch, IconUsers } from '@/components/ui/icons'
import { PageHeader } from '@/components/ui/PageHeader'
import { Tabs } from '@/components/ui/Tabs'
import { countActiveHostedClasses, requireAdmin } from '@/lib/admin'
import { matchesSearch, searchWhere } from '@/lib/studentData'
import { getPayloadClient } from '@/lib/teacher'
import type { User } from '@/payload-types'

export const metadata: Metadata = { title: 'People' }
export const dynamic = 'force-dynamic'

const TABS = [
  { key: 'all', label: 'Everyone' },
  { key: 'student', label: 'Students' },
  { key: 'teacher', label: 'Teachers' },
  { key: 'admin', label: 'Admins' },
] as const
type Tab = (typeof TABS)[number]['key']
const PAGE_SIZE = 25
const roleLabel = { admin: 'Admin', teacher: 'Teacher', student: 'Student' } as const
const roleTone: Record<User['role'], BadgeTone> = {
  admin: 'accent',
  teacher: 'brand',
  student: 'neutral',
}

const select = {
  name: true,
  username: true,
  role: true,
  teacherStatus: true,
  createdAt: true,
} as const

/** Teacher-account state worth a badge (approved teachers already show it in their role). */
const StatusBadge = ({ status }: { status: User['teacherStatus'] }) =>
  status === 'pending' ? (
    <Badge tone="warning">Wants to teach</Badge>
  ) : status === 'rejected' ? (
    <Badge tone="danger">Request rejected</Badge>
  ) : status === 'removed' ? (
    <Badge>Access removed</Badge>
  ) : null

export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{ role?: string; q?: string; page?: string }>
}) {
  const user = await requireAdmin('/manage/people')
  const sp = await searchParams
  const tab: Tab = TABS.some((t) => t.key === sp.role) ? (sp.role as Tab) : 'all'
  const q = typeof sp.q === 'string' ? sp.q.slice(0, 100) : ''
  const page = Math.max(1, Math.min(1000, Number.parseInt(sp.page ?? '1', 10) || 1))

  const fields = ['name', 'username']
  const parts = [tab === 'all' ? null : { role: { equals: tab } }, searchWhere(q, fields)].filter(
    Boolean,
  ) as Where[]

  const payload = await getPayloadClient()
  const where = parts.length ? { and: parts } : undefined
  const common = { collection: 'users', where, sort: '-createdAt', depth: 0, select, user } as const
  // `%` and `_` can't be searched literally in the database, so matchesSearch() filters
  // those searches here. Filter the whole list first, then page it, so counts stay right.
  const literal = /[%_\\]/.test(q)
  let people: Pick<User, keyof typeof select | 'id'>[]
  let total: number
  if (literal) {
    const all = await payload.find({
      ...common,
      limit: 5000,
      pagination: false,
      overrideAccess: false,
    })
    const matched = all.docs.filter((u) => matchesSearch(u, q, fields))
    total = matched.length
    people = matched.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  } else {
    const res = await payload.find({ ...common, limit: PAGE_SIZE, page, overrideAccess: false })
    total = res.totalDocs
    people = res.docs
  }
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const href = (next: { role?: Tab; page?: number; q?: string }) => {
    const params = new URLSearchParams()
    const role = next.role ?? tab
    const query = next.q ?? q
    if (role !== 'all') params.set('role', role)
    if (query) params.set('q', query)
    if (next.page && next.page > 1) params.set('page', String(next.page))
    const s = params.toString()
    return s ? `/manage/people?${s}` : '/manage/people'
  }

  // Past the last page (an old link, or a list that got shorter): go to the last page
  if (page > totalPages) redirect(href({ page: totalPages }))

  const activeClasses = await countActiveHostedClasses(
    people.filter((u) => u.teacherStatus === 'approved').map((u) => u.id),
  )

  return (
    <>
      <PageHeader
        title="People"
        subtitle={`Everyone with an account. ${total === 1 ? '1 person matches.' : `${total} people match.`}`}
      />

      <div className="people-bar">
        <Tabs
          label="Filter by role"
          items={TABS.map((t) => ({
            href: href({ role: t.key, page: 1 }),
            label: t.label,
            current: tab === t.key,
          }))}
        />
        <form className="people-search" action="/manage/people" method="get" role="search">
          {tab !== 'all' ? <input type="hidden" name="role" value={tab} /> : null}
          <div className="search">
            <IconSearch />
            <input
              className="input"
              type="search"
              name="q"
              defaultValue={q}
              maxLength={100}
              placeholder="Search name or username"
              aria-label="Search people by name or username"
              enterKeyHint="search"
            />
          </div>
          {q ? (
            <Link className="btn btn-quiet btn-sm" href={href({ q: '', page: 1 })}>
              Clear
            </Link>
          ) : null}
        </form>
      </div>

      {people.length ? (
        <div className="panel table-wrap admin-table-wrap">
          <table className="table admin-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col" className="col-wide">
                  Username
                </th>
                <th scope="col" className="col-wide">
                  Role
                </th>
                <th scope="col" className="col-wide">
                  Status
                </th>
                <th scope="col" className="col-wide">
                  Joined
                </th>
                <th scope="col" className="col-actions">
                  <span className="admin-vh">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {people.map((u) => (
                <tr key={u.id}>
                  <td>
                    <PersonCell
                      name={u.name}
                      username={u.username}
                      isYou={u.id === user.id}
                      metaOnPhones
                      meta={
                        <>
                          <span>
                            @{u.username} · {roleLabel[u.role]}
                          </span>
                          <StatusBadge status={u.teacherStatus} />
                        </>
                      }
                    />
                  </td>
                  <td className="col-wide muted">@{u.username}</td>
                  <td className="col-wide">
                    <Badge tone={roleTone[u.role]}>{roleLabel[u.role]}</Badge>
                  </td>
                  <td className="col-wide">
                    <StatusBadge status={u.teacherStatus} />
                  </td>
                  <td className="col-wide">
                    <DateCell iso={u.createdAt} />
                  </td>
                  <td className="col-actions">
                    <TeacherApproval
                      id={u.id}
                      name={u.name || u.username}
                      status={u.teacherStatus}
                      role={u.role}
                      activeClasses={activeClasses.get(u.id) ?? 0}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState
          icon={q ? <IconSearch /> : <IconUsers />}
          title={q ? 'No one matches that search' : 'No one here yet'}
          action={
            q ? (
              <Link className="btn btn-secondary btn-sm" href={href({ q: '', page: 1 })}>
                Clear search
              </Link>
            ) : undefined
          }
        >
          {q ? 'Try part of a name or a username.' : 'People show up here once they sign up.'}
        </EmptyState>
      )}

      {totalPages > 1 ? (
        <nav className="pagination" aria-label="Pages">
          {page > 1 ? (
            <Link className="btn btn-secondary btn-sm" href={href({ page: page - 1 })}>
              Previous
            </Link>
          ) : (
            <span className="btn btn-secondary btn-sm" aria-disabled="true">
              Previous
            </span>
          )}
          <span>
            Page {page} of {totalPages}
          </span>
          {page < totalPages ? (
            <Link className="btn btn-secondary btn-sm" href={href({ page: page + 1 })}>
              Next
            </Link>
          ) : (
            <span className="btn btn-secondary btn-sm" aria-disabled="true">
              Next
            </span>
          )}
        </nav>
      ) : null}
    </>
  )
}
