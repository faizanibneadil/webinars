import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { PersonCell } from '@/components/admin/PersonCell'
import { TeacherApproval } from '@/components/admin/TeacherApproval'
import { LocalTime } from '@/components/teacher/LocalTime'
import { StatusPill } from '@/components/teacher/StatusPill'
import { Badge } from '@/components/ui/Badge'
import { DateBlock } from '@/components/ui/DateBlock'
import { EmptyState } from '@/components/ui/EmptyState'
import {
  IconAlert,
  IconCalendar,
  IconCheck,
  IconChevronRight,
  IconExternal,
  IconInbox,
  IconPresent,
  IconUsers,
} from '@/components/ui/icons'
import { PageHeader } from '@/components/ui/PageHeader'
import { Panel } from '@/components/ui/Panel'
import { StatGrid, StatTile } from '@/components/ui/StatTile'
import { requireAdmin, upcomingSince } from '@/lib/admin'
import { getRequest } from '@/lib/request'
import { displayStatus } from '@/lib/studentData'
import { getPayloadClient, getPeople, personLabel, relId } from '@/lib/teacher'
import { isRealtimeConfigured } from '@/realtime/client'
import { getStoredSetupReport, setupProblem } from '@/realtime/meeting'

export const metadata: Metadata = { title: 'Admin overview' }
export const dynamic = 'force-dynamic'

// Rows only need these fields: no thumbnails or courses are populated (depth 0)
const classSelect = {
  title: true,
  startTime: true,
  duration: true,
  status: true,
  host: true,
} as const

export default async function AdminHome() {
  const user = await requireAdmin('/manage')
  const payload = await getPayloadClient()
  const as = { req: await getRequest(user), overrideAccess: false } as const
  const since = upcomingSince()
  const scheduledWhere = {
    and: [{ status: { equals: 'scheduled' } }, { startTime: { greater_than: since } }],
  }

  const [requests, live, upcoming, students, teachers, recordings, failedImports] =
    await Promise.all([
      payload.find({
        collection: 'users',
        where: { teacherStatus: { equals: 'pending' } },
        // Same order as /manage/teachers
        sort: ['teacherRequestedAt', 'createdAt'],
        limit: 5,
        depth: 0,
        select: {
          name: true,
          username: true,
          role: true,
          teacherStatus: true,
          teacherRequestedAt: true,
          createdAt: true,
        },
        ...as,
      }),
      payload.find({
        collection: 'webinars',
        where: { status: { equals: 'live' } },
        sort: 'startTime',
        limit: 20,
        depth: 0,
        select: classSelect,
        ...as,
      }),
      // Its totalDocs is the "Upcoming classes" tile, so no separate count is needed
      payload.find({
        collection: 'webinars',
        where: scheduledWhere,
        sort: 'startTime',
        limit: 6,
        depth: 0,
        select: classSelect,
        ...as,
      }),
      payload.count({ collection: 'users', where: { role: { equals: 'student' } }, ...as }),
      payload.count({ collection: 'users', where: { role: { equals: 'teacher' } }, ...as }),
      payload.count({ collection: 'media', where: { webinar: { exists: true } }, ...as }),
      payload.count({
        collection: 'recording-imports',
        where: { status: { equals: 'failed' } },
        ...as,
      }),
    ])

  const classes = [...live.docs, ...upcoming.docs]
  const hosts = await getPeople(classes.map((w) => relId(w.host)))
  const realtimeReady = isRealtimeConfigured()
  const realtimeProblem = realtimeReady
    ? setupProblem(await getStoredSetupReport({ payload }).catch((): null => null))
    : null
  const waitingMore = requests.totalDocs - requests.docs.length

  return (
    <>
      <PageHeader
        title="Admin overview"
        subtitle="Approve teachers and keep an eye on classes across the school."
      />

      <div className="admin-overview">
        {!realtimeReady ? (
          <div className="alert alert-warning admin-callout">
            <span className="admin-callout-icon">
              <IconAlert />
            </span>
            <div>
              <p>
                Live classes are not switched on yet. Start class and Join show a &quot;not set
                up&quot; message until <code>REALTIMEKIT_APP_ID</code> and{' '}
                <code>REALTIMEKIT_API_TOKEN</code> are added. Everything else works.
              </p>
              <details className="admin-disclosure">
                <summary>How to set up</summary>
                <ol>
                  <li>
                    In the Cloudflare dashboard, open Realtime, then RealtimeKit, and create an app.
                    Copy its App ID.
                  </li>
                  <li>Create an API token with the Realtime permission for the same account.</li>
                  <li>
                    In GitHub, open Settings, Secrets, Actions and add{' '}
                    <code>REALTIMEKIT_APP_ID</code> and <code>REALTIMEKIT_API_TOKEN</code>.
                  </li>
                  <li>Run the production deploy again.</li>
                </ol>
              </details>
            </div>
          </div>
        ) : null}
        {realtimeProblem ? (
          <div className="alert alert-error" role="alert">
            <IconAlert />
            <span>
              Live classes have a setup problem (checked every 15 minutes): {realtimeProblem}
            </span>
          </div>
        ) : null}
        {failedImports.totalDocs > 0 ? (
          <div className="alert alert-error">
            <IconAlert />
            <span>
              {failedImports.totalDocs === 1
                ? '1 recording could not be copied'
                : `${failedImports.totalDocs} recordings could not be copied`}{' '}
              to storage. Open the class and press &quot;Check for recordings&quot; to try again.
            </span>
          </div>
        ) : null}

        <StatGrid label="School at a glance">
          <StatTile
            label="Students"
            value={students.totalDocs}
            note="See students"
            href="/manage/people?role=student"
          />
          <StatTile
            label="Teachers"
            value={teachers.totalDocs}
            note={
              requests.totalDocs ? `${requests.totalDocs} waiting for approval` : 'See teachers'
            }
            href={requests.totalDocs ? '/manage/teachers' : '/manage/teachers?show=approved'}
          />
          <StatTile
            label="Upcoming classes"
            value={upcoming.totalDocs}
            note={live.docs.length ? `${live.docs.length} live now` : undefined}
          />
          <StatTile label="Recordings" value={recordings.totalDocs} />
        </StatGrid>

        <div className="split">
          <div className="admin-main">
            <Panel
              title="Teacher requests"
              flush
              actions={
                <Link className="btn btn-quiet btn-sm" href="/manage/teachers">
                  View all
                  <IconChevronRight />
                </Link>
              }
            >
              {requests.docs.length ? (
                <ul className="rows">
                  {requests.docs.map((u) => (
                    <li key={u.id} className="row no-thumb admin-request">
                      <PersonCell
                        name={u.name}
                        username={u.username}
                        meta={
                          <>
                            @{u.username} · asked{' '}
                            <LocalTime iso={u.teacherRequestedAt || u.createdAt} />
                          </>
                        }
                      />
                      <div className="side">
                        <TeacherApproval
                          id={u.id}
                          name={u.name || u.username}
                          status={u.teacherStatus}
                          role={u.role}
                          showReject
                          menu={false}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState bare icon={<IconInbox />} title="No one is waiting">
                  New teacher sign ups and students who ask to teach show up here.
                </EmptyState>
              )}
              {waitingMore > 0 ? (
                <p className="panel-foot">
                  <Link className="link" href="/manage/teachers">
                    {waitingMore} more waiting
                  </Link>
                </p>
              ) : null}
            </Panel>

            <Panel
              title={live.docs.length ? 'Live and coming up' : 'Coming up'}
              flush
              actions={
                <Link className="btn btn-quiet btn-sm" href="/teacher/classes">
                  All classes
                  <IconChevronRight />
                </Link>
              }
            >
              {classes.length ? (
                <ul className="rows">
                  {classes.map((w) => {
                    const status = displayStatus(w)
                    return (
                      <li key={w.id}>
                        <Link className="row row-link" href={`/teacher/classes/${w.id}`}>
                          <DateBlock iso={w.startTime} live={status === 'live'} />
                          <div>
                            <h3>{w.title}</h3>
                            <p className="meta">
                              <LocalTime iso={w.startTime} /> · {w.duration} min ·{' '}
                              {personLabel(hosts.get(relId(w.host) ?? -1))}
                            </p>
                          </div>
                          <div className="side">
                            <StatusPill status={status} />
                          </div>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <EmptyState bare icon={<IconCalendar />} title="No classes on the calendar">
                  Scheduled classes from every teacher show up here.
                </EmptyState>
              )}
            </Panel>
          </div>

          <aside className="admin-aside" aria-label="Status and links">
            <Panel title="Live classes">
              <div className="admin-status">
                {!realtimeReady ? (
                  <Badge tone="warning">Not set up</Badge>
                ) : realtimeProblem ? (
                  <Badge tone="danger">Needs attention</Badge>
                ) : (
                  <Badge tone="success">
                    <IconCheck />
                    Connected
                  </Badge>
                )}
                <p>
                  {!realtimeReady
                    ? 'Teachers cannot start classes until RealtimeKit is set up.'
                    : realtimeProblem
                      ? 'RealtimeKit is set up but its last check failed. See the notice above.'
                      : 'RealtimeKit is set up. Teachers can start classes and students can join.'}
                </p>
              </div>
            </Panel>

            <Panel title="Quick links" flush>
              <ul className="admin-links">
                <li>
                  <Link href="/manage/people">
                    <IconUsers />
                    <span>People</span>
                    <IconChevronRight />
                  </Link>
                </li>
                <li>
                  <Link href="/teacher">
                    <IconPresent />
                    <span>Teaching area</span>
                    <IconChevronRight />
                  </Link>
                </li>
                <li>
                  {/* Payload admin has its own root layout: full page load */}
                  {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                  <a href="/admin">
                    <IconExternal />
                    <span>Open Payload admin</span>
                    <IconChevronRight />
                  </a>
                </li>
              </ul>
            </Panel>
          </aside>
        </div>
      </div>
    </>
  )
}
