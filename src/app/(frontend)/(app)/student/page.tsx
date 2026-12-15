import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { TeacherRequest } from '@/components/app/TeacherRequest'
import { AutoRefresh } from '@/components/student/AutoRefresh'
import { JoinPanel } from '@/components/student/JoinPanel'
import { StudentClassRow } from '@/components/student/parts'
import { LocalTime } from '@/components/teacher/LocalTime'
import { StatusPill } from '@/components/teacher/StatusPill'
import { IconCalendar, IconRecording } from '@/components/ui/icons'
import { getPayloadClient, requireStudent } from '@/lib/student'
import {
  findRecordings,
  findUpcomingClasses,
  getMyEnrollments,
  isSoon,
  pickUpcoming,
} from '@/lib/studentData'
import { getPeople, personLabel, relId } from '@/lib/teacher'

export const metadata: Metadata = { title: 'My classes' }
export const dynamic = 'force-dynamic'

export default async function StudentHome() {
  const user = await requireStudent('/student')
  const payload = await getPayloadClient()

  const [mine, classes, recordings] = await Promise.all([
    getMyEnrollments(payload, user),
    findUpcomingClasses(payload, user),
    findRecordings(payload, user, { limit: 4 }),
  ])
  const upcoming = pickUpcoming(classes, mine)
  const next = upcoming[0]
  const later = upcoming.slice(1, 7)
  const people = await getPeople(next ? [relId(next.host)] : [])

  // Requests that still matter: waiting ones, plus recent answers. A request still waiting
  // for a class that is already over (or cancelled) can't be answered usefully: leave it out.
  const requests = mine.docs
    .filter((e) => {
      if (e.course && typeof e.course === 'object') return true
      if (!e.webinar || typeof e.webinar !== 'object') return false
      return !(e.status === 'pending' && ['ended', 'cancelled'].includes(e.webinar.status))
    })
    .slice(0, 6)

  const firstName = (user.name || user.username).split(' ')[0]
  const soon = next ? isSoon(next) : false

  return (
    <>
      {soon ? <AutoRefresh /> : null}
      <div className="page-head">
        <div>
          <h1>Hi {firstName}</h1>
          <p>Your live classes, requests and recordings in one place.</p>
        </div>
        <div className="actions">
          <Link className="btn btn-ghost" href="/student/browse">
            Browse classes
          </Link>
        </div>
      </div>

      <div className="stack" style={{ gap: '2rem' }}>
        {next ? (
          <JoinPanel
            webinar={next}
            canJoin
            teacher={personLabel(people.get(relId(next.host) ?? -1))}
            showDetailsLink
          />
        ) : (
          <section className="panel empty">
            <IconCalendar />
            <h2 style={{ fontSize: '1.25rem' }}>No classes coming up</h2>
            <p>
              Find a class or course to join. Classes your teachers add you to show up here too.
            </p>
            <Link className="btn btn-dark" href="/student/browse">
              Browse classes
            </Link>
          </section>
        )}

        <div className="split">
          <section>
            <div className="section-title">
              <h2>Coming up</h2>
              <Link className="link small" href="/student/classes">
                All my classes
              </Link>
            </div>
            {later.length ? (
              <ul className="rows">
                {later.map((w) => (
                  <StudentClassRow key={w.id} webinar={w} />
                ))}
              </ul>
            ) : (
              <p className="muted small">Nothing else on your calendar yet.</p>
            )}

            <div className="section-title" style={{ marginTop: '2rem' }}>
              <h2>New recordings</h2>
              <Link className="link small" href="/student/recordings">
                All recordings
              </Link>
            </div>
            {recordings.length ? (
              <ul className="rows">
                {recordings.map((m) => {
                  const w = m.webinar as { id: number; title: string }
                  return (
                    <li key={m.id}>
                      <Link className="row row-link" href={`/student/recordings/${m.id}`}>
                        <span className="thumb">
                          <IconRecording />
                        </span>
                        <div>
                          <h3>{w.title}</h3>
                          <p className="meta">
                            Recorded <LocalTime iso={m.createdAt} mode="date" />
                          </p>
                        </div>
                        <span />
                      </Link>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="muted small">
                When a teacher shares a class recording with you, it shows up here.
              </p>
            )}
          </section>

          <section className="stack" style={{ gap: '2rem' }}>
            <div>
              <div className="section-title">
                <h2>Your requests</h2>
              </div>
              {requests.length ? (
                <ul className="rows">
                  {requests.map((e) => {
                    const isCourse = Boolean(e.course && typeof e.course === 'object')
                    const target = (isCourse ? e.course : e.webinar) as {
                      id: number
                      title: string
                    }
                    return (
                      <li key={e.id}>
                        <Link
                          className="row row-link no-thumb"
                          href={`/student/${isCourse ? 'courses' : 'classes'}/${target.id}`}
                        >
                          <div>
                            <h3>{target.title}</h3>
                            <p className="meta">
                              {isCourse ? 'Course' : 'Class'}, asked{' '}
                              <LocalTime iso={e.createdAt} mode="date" />
                            </p>
                          </div>
                          <div className="side">
                            <StatusPill status={e.status} />
                          </div>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="muted small">
                  Some classes need the teacher to approve you first. Your requests and their
                  answers show up here.
                </p>
              )}
            </div>
            <TeacherRequest userId={user.id} status={user.teacherStatus} />
          </section>
        </div>
      </div>
    </>
  )
}
