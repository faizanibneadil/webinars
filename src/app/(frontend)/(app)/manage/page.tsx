import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { TeacherApproval } from '@/components/admin/TeacherApproval'
import { ClassRow } from '@/components/teacher/ClassRow'
import { LocalTime } from '@/components/teacher/LocalTime'
import { requireAdmin, upcomingSince } from '@/lib/admin'
import { getRequest } from '@/lib/request'
import { getPayloadClient, getPeople, listPopulate, personLabel, relId } from '@/lib/teacher'
import { isRealtimeConfigured } from '@/realtime/client'
import { getStoredSetupReport, setupProblem } from '@/realtime/meeting'

export const metadata: Metadata = { title: 'Admin overview' }
export const dynamic = 'force-dynamic'

export default async function AdminHome() {
  const user = await requireAdmin('/manage')
  const payload = await getPayloadClient()
  const as = { req: await getRequest(user), overrideAccess: false } as const
  const since = upcomingSince()

  const [requests, live, upcoming, students, teachers, scheduled, recordings, failedImports] =
    await Promise.all([
      payload.find({
        collection: 'users',
        where: { teacherStatus: { equals: 'pending' } },
        // Same order as /manage/teachers
        sort: ['teacherRequestedAt', 'createdAt'],
        limit: 5,
        depth: 0,
        ...as,
      }),
      payload.find({
        collection: 'webinars',
        where: { status: { equals: 'live' } },
        sort: 'startTime',
        limit: 20,
        depth: 1,
        populate: listPopulate,
        ...as,
      }),
      payload.find({
        collection: 'webinars',
        where: {
          and: [{ status: { equals: 'scheduled' } }, { startTime: { greater_than: since } }],
        },
        sort: 'startTime',
        limit: 6,
        depth: 1,
        populate: listPopulate,
        ...as,
      }),
      payload.count({ collection: 'users', where: { role: { equals: 'student' } }, ...as }),
      payload.count({ collection: 'users', where: { role: { equals: 'teacher' } }, ...as }),
      payload.count({
        collection: 'webinars',
        where: {
          and: [{ status: { equals: 'scheduled' } }, { startTime: { greater_than: since } }],
        },
        ...as,
      }),
      payload.count({ collection: 'media', where: { webinar: { exists: true } }, ...as }),
      payload.count({
        collection: 'recording-imports',
        where: { status: { equals: 'failed' } },
        ...as,
      }),
    ])

  const hosts = await getPeople([...live.docs, ...upcoming.docs].map((w) => relId(w.host)))
  const realtimeReady = isRealtimeConfigured()
  const realtimeProblem = realtimeReady
    ? setupProblem(await getStoredSetupReport({ payload }).catch((): null => null))
    : null

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Admin overview</h1>
          <p>Approve teachers and keep an eye on classes across the school.</p>
        </div>
      </div>

      <div className="stack" style={{ gap: '2rem' }}>
        {!realtimeReady ? (
          <div className="alert alert-warning">
            Live classes are not switched on yet. Create a RealtimeKit app in the Cloudflare
            dashboard, then add REALTIMEKIT_APP_ID and REALTIMEKIT_API_TOKEN as GitHub Actions
            secrets and run the production deploy again. Until then, Start class and Join show a
            &quot;not set up&quot; message. Everything else works.
          </div>
        ) : null}
        {realtimeProblem ? (
          <div className="alert alert-error">
            Live classes have a setup problem (checked every 15 minutes): {realtimeProblem}
          </div>
        ) : null}
        {failedImports.totalDocs > 0 ? (
          <div className="alert alert-error">
            {failedImports.totalDocs === 1
              ? '1 recording could not be copied'
              : `${failedImports.totalDocs} recordings could not be copied`}{' '}
            to storage. Open the class and press &quot;Check for recordings&quot; to try again.
          </div>
        ) : null}

        <section>
          <div className="section-title">
            <h2>Teacher requests</h2>
            <Link className="link small" href="/manage/teachers">
              All requests
            </Link>
          </div>
          {requests.docs.length ? (
            <ul className="rows">
              {requests.docs.map((u) => (
                <li key={u.id} className="row no-thumb">
                  <div>
                    <h3>{u.name || u.username}</h3>
                    <p className="meta">
                      @{u.username} · asked <LocalTime iso={u.teacherRequestedAt || u.createdAt} />
                    </p>
                  </div>
                  <div className="side">
                    <TeacherApproval id={u.id} status={u.teacherStatus} role={u.role} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">No one is waiting for teacher approval.</p>
          )}
          {requests.totalDocs > requests.docs.length ? (
            <p className="small" style={{ marginTop: '0.75rem' }}>
              <Link className="link" href="/manage/teachers">
                {requests.totalDocs - requests.docs.length} more waiting
              </Link>
            </p>
          ) : null}
        </section>

        <div className="split">
          <section>
            <div className="section-title">
              <h2>{live.docs.length ? 'Live and coming up' : 'Coming up'}</h2>
              <Link className="link small" href="/teacher/classes">
                All classes
              </Link>
            </div>
            {live.docs.length || upcoming.docs.length ? (
              <ul className="rows">
                {[...live.docs, ...upcoming.docs].map((w) => (
                  <ClassRow
                    key={w.id}
                    webinar={w}
                    host={personLabel(hosts.get(relId(w.host) ?? -1))}
                  />
                ))}
              </ul>
            ) : (
              <p className="muted small">No classes on the calendar yet.</p>
            )}
          </section>

          <section className="panel">
            <h2 style={{ fontSize: 'var(--text-body)', marginBottom: '1rem' }}>
              School at a glance
            </h2>
            <dl className="facts">
              <dt>Students</dt>
              <dd>{students.totalDocs}</dd>
              <dt>Teachers</dt>
              <dd>{teachers.totalDocs}</dd>
              <dt>Upcoming classes</dt>
              <dd>{scheduled.totalDocs}</dd>
              <dt>Recordings</dt>
              <dd>{recordings.totalDocs}</dd>
              <dt>Live classes</dt>
              <dd>{realtimeReady ? 'Set up' : 'Not set up yet'}</dd>
            </dl>
            <p className="small muted" style={{ marginTop: '1.25rem' }}>
              <Link className="link" href="/manage/people">
                See everyone
              </Link>
            </p>
          </section>
        </div>
      </div>
    </>
  )
}
