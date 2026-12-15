import type { Metadata } from 'next'
import Link from 'next/link'
import type { Where } from 'payload'
import React from 'react'

import { TeacherApproval } from '@/components/admin/TeacherApproval'
import { LocalTime } from '@/components/teacher/LocalTime'
import { IconCheck } from '@/components/ui/icons'
import { requireAdmin } from '@/lib/admin'
import { matchesSearch, searchWhere } from '@/lib/studentData'
import { getPayloadClient } from '@/lib/teacher'

export const metadata: Metadata = { title: 'People' }
export const dynamic = 'force-dynamic'

const TABS = [
  { key: 'all', label: 'Everyone' },
  { key: 'student', label: 'Students' },
  { key: 'teacher', label: 'Teachers' },
  { key: 'admin', label: 'Admins' },
] as const
type Tab = (typeof TABS)[number]['key']
const PAGE_SIZE = 50
const roleLabel = { admin: 'Admin', teacher: 'Teacher', student: 'Student' } as const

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
  const res = await payload.find({
    collection: 'users',
    where: parts.length ? { and: parts } : undefined,
    sort: '-createdAt',
    limit: PAGE_SIZE,
    page,
    depth: 0,
    user,
    overrideAccess: false,
  })
  const people = res.docs.filter((u) => matchesSearch(u, q, fields))

  const href = (next: { role?: Tab; page?: number }) => {
    const params = new URLSearchParams()
    const role = next.role ?? tab
    if (role !== 'all') params.set('role', role)
    if (q) params.set('q', q)
    if (next.page && next.page > 1) params.set('page', String(next.page))
    const s = params.toString()
    return s ? `/manage/people?${s}` : '/manage/people'
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>People</h1>
          <p>
            Everyone with an account. {res.totalDocs === 1 ? '1 person' : `${res.totalDocs} people`}{' '}
            match.
          </p>
        </div>
      </div>
      <div className="browse-bar">
        <nav className="tabs" aria-label="Filter by role">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={href({ role: t.key })}
              aria-current={tab === t.key ? 'page' : undefined}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <form className="filters" action="/manage/people" method="get" role="search">
          {tab !== 'all' ? <input type="hidden" name="role" value={tab} /> : null}
          <label className="sr-only" htmlFor="people-q">
            Search people
          </label>
          <input
            id="people-q"
            className="input"
            type="search"
            name="q"
            defaultValue={q}
            maxLength={100}
            placeholder="Search name or username"
          />
          <button type="submit" className="btn btn-dark">
            Search
          </button>
        </form>
      </div>

      {people.length ? (
        <ul className="rows">
          {people.map((u) => (
            <li key={u.id} className="row no-thumb">
              <div>
                <h3>
                  {u.name || u.username}
                  {u.id === user.id ? ' (you)' : ''}
                </h3>
                <p className="meta">
                  @{u.username} · {roleLabel[u.role]} · joined <LocalTime iso={u.createdAt} />
                </p>
              </div>
              <div className="side">
                {u.teacherStatus === 'pending' ? (
                  <span className="status status-pending">Wants to teach</span>
                ) : u.teacherStatus === 'rejected' ? (
                  <span className="status status-rejected">Teacher request rejected</span>
                ) : null}
                <TeacherApproval id={u.id} status={u.teacherStatus} role={u.role} />
                {/* Payload admin has its own root layout: full page load */}
                <a className="link small" href={`/admin/collections/users/${u.id}`}>
                  Edit
                </a>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <section className="panel empty">
          <IconCheck />
          <p>{q ? 'No one matches that search.' : 'No one here yet.'}</p>
        </section>
      )}

      {res.totalPages > 1 ? (
        <nav className="inline-actions" aria-label="Pages" style={{ marginTop: '1.5rem' }}>
          {res.hasPrevPage ? (
            <Link className="btn btn-ghost btn-sm" href={href({ page: page - 1 })}>
              Previous
            </Link>
          ) : null}
          <span className="small muted" style={{ alignSelf: 'center' }}>
            Page {res.page} of {res.totalPages}
          </span>
          {res.hasNextPage ? (
            <Link className="btn btn-ghost btn-sm" href={href({ page: page + 1 })}>
              Next
            </Link>
          ) : null}
        </nav>
      ) : null}
    </>
  )
}
