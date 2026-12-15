import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { ClassRow } from '@/components/teacher/ClassRow'
import { GateView } from '@/components/teacher/GateView'
import { LocalTime } from '@/components/teacher/LocalTime'
import { IconCourse, IconLive } from '@/components/ui/icons'
import {
  getMyCourses,
  getMyWebinars,
  getPayloadClient,
  isLongPast,
  mediaUrl,
  requireTeacher,
} from '@/lib/teacher'

export const metadata: Metadata = { title: 'Teacher dashboard' }
export const dynamic = 'force-dynamic'

export default async function TeacherHome() {
  const gate = await requireTeacher('/teacher')
  if (!gate.ok) return <GateView gate={gate} />
  const { user } = gate

  const courses = await getMyCourses(user)
  const active = await getMyWebinars(user, {
    courseIds: courses.map((c) => c.id),
    extra: { status: { in: ['scheduled', 'live'] } },
  })
  const drafts = await getMyWebinars(user, {
    courseIds: courses.map((c) => c.id),
    extra: { status: { equals: 'draft' } },
    sort: '-updatedAt',
    limit: 5,
  })
  const payload = await getPayloadClient()
  const { totalDocs: pending } = await payload.count({
    collection: 'enrollments',
    where: { status: { equals: 'pending' } },
    user,
    overrideAccess: false,
  })

  const live = active.find((w) => w.status === 'live')
  // Scheduled classes not long past their end are still "upcoming" (teacher may start late)
  const upcoming = active.filter((w) => w.status === 'scheduled' && !isLongPast(w))
  const next = live ?? upcoming[0]
  const later = active.filter((w) => w !== next).slice(0, 6)
  const firstName = (user.name || user.username).split(' ')[0]

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Welcome, {firstName}</h1>
          <p>Plan courses and classes, then go live with your students.</p>
        </div>
        <div className="actions">
          <Link className="btn btn-primary" href="/teacher/classes/new">
            New class
          </Link>
          <Link className="btn btn-ghost" href="/teacher/courses/new">
            New course
          </Link>
        </div>
      </div>

      <div className="stack" style={{ gap: '2rem' }}>
        {next ? (
          <section className="next-class on-board">
            <div>
              <p className="when">
                {next.status === 'live' ? (
                  'Live now'
                ) : (
                  <>
                    Next class, <LocalTime iso={next.startTime} />
                  </>
                )}
              </p>
              <h2 style={{ marginTop: '0.5rem' }}>{next.title}</h2>
              <p>
                {next.duration} min
                {next.course && typeof next.course === 'object' ? ` · ${next.course.title}` : ''}
              </p>
            </div>
            <Link
              className="btn btn-primary"
              href={next.status === 'live' ? `/live/${next.id}` : `/teacher/classes/${next.id}`}
            >
              {next.status === 'live' ? 'Enter class' : 'Open class'}
            </Link>
          </section>
        ) : (
          <section className="panel empty">
            <IconLive />
            <h2 style={{ fontSize: '1.25rem' }}>No classes scheduled</h2>
            <p>
              Create a class, pick a time and who can join. Students see it once it is scheduled.
            </p>
            <Link className="btn btn-dark" href="/teacher/classes/new">
              Plan a class
            </Link>
          </section>
        )}

        {pending > 0 ? (
          <div
            className="alert alert-warning"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.75rem',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span>
              {pending === 1 ? '1 student is' : `${pending} students are`} waiting for you to
              approve their enrollment.
            </span>
            <Link className="link" href="/teacher/requests">
              Review requests
            </Link>
          </div>
        ) : null}

        <div className="split">
          <section>
            <div className="section-title">
              <h2>Coming up</h2>
              <Link className="link small" href="/teacher/classes">
                All classes
              </Link>
            </div>
            {later.length ? (
              <ul className="rows">
                {later.map((w) => (
                  <ClassRow key={w.id} webinar={w} />
                ))}
              </ul>
            ) : (
              <p className="muted small">Nothing else on the calendar yet.</p>
            )}
            {drafts.length ? (
              <>
                <div className="section-title" style={{ marginTop: '2rem' }}>
                  <h2>Drafts</h2>
                  <Link className="link small" href="/teacher/classes?show=drafts">
                    All drafts
                  </Link>
                </div>
                <ul className="rows">
                  {drafts.map((w) => (
                    <ClassRow key={w.id} webinar={w} />
                  ))}
                </ul>
              </>
            ) : null}
          </section>

          <section>
            <div className="section-title">
              <h2>Your courses</h2>
              <Link className="link small" href="/teacher/courses">
                All courses
              </Link>
            </div>
            {courses.length ? (
              <ul className="rows">
                {courses.slice(0, 6).map((c) => {
                  const thumb = mediaUrl(c.thumbnail)
                  return (
                    <li key={c.id}>
                      <Link className="row row-link" href={`/teacher/courses/${c.id}`}>
                        {thumb ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img className="thumb" src={thumb} alt="" />
                        ) : (
                          <span className="thumb">
                            <IconCourse />
                          </span>
                        )}
                        <div>
                          <h3>{c.title}</h3>
                        </div>
                        <span />
                      </Link>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="muted small">
                Courses group many classes under one title, with one set of students.{' '}
                <Link className="link" href="/teacher/courses/new">
                  Create a course
                </Link>
              </p>
            )}
          </section>
        </div>
      </div>
    </>
  )
}
