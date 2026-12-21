import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { ClassRow } from '@/collections/Webinars/components/ClassRow'
import { GateView } from '@/components/GateView'
import { LocalTime } from '@/components/LocalTime'
import { StatusPill } from '@/components/StatusPill'
import { EmptyState } from '@/components/ui/EmptyState'
import { IconChevronRight, IconCourse, IconInbox, IconLive } from '@/components/ui/icons'
import { PageHeader } from '@/components/ui/PageHeader'
import { Section } from '@/components/ui/Section'
import { StatGrid, StatTile } from '@/components/ui/StatTile'
import { isLongPast } from '@/utilities/isLongPast'
import { requireTeacher } from '@/utilities/requireTeacher'
import { parseRelId } from '@/utilities/parseRelId'
import { getMyCourses } from '@/utilities/getMyCourses'
import { getMyWebinars } from '@/utilities/getMyWebinars'
import { mediaUrl } from '@/utilities/mediaUrl'
import { countWaitingRequests } from '@/utilities/countWaitingRequests'

export const metadata: Metadata = { title: 'Teacher dashboard' }
export const dynamic = 'force-dynamic'

const WEEK = 7 * 24 * 3600_000

/** Starts within the next week (kept outside render so the clock read is not in the component) */
const withinWeek = (iso: string) => new Date(iso).getTime() - Date.now() < WEEK

export default async function TeacherHome() {
  const gate = await requireTeacher('/teacher')
  if (!gate.ok) return <GateView gate={gate} />
  const { user } = gate

  // Independent loads run together; course ids for the class queries come from the cached
  // access scope
  const [courses, active, drafts, pending] = await Promise.all([
    getMyCourses(user),
    getMyWebinars(user, { extra: { status: { in: ['scheduled', 'live'] } } }),
    getMyWebinars(user, {
      extra: { status: { equals: 'draft' } },
      sort: '-updatedAt',
      limit: 5,
    }),
    countWaitingRequests(user),
  ])

  const live = active.find((w) => w.status === 'live')
  // Scheduled classes not long past their end are still "upcoming" (teacher may start late)
  const upcoming = active.filter((w) => w.status === 'scheduled' && !isLongPast(w))
  const next = live ?? upcoming[0]
  const later = active
    .filter((w) => w !== next && (w.status === 'live' || !isLongPast(w)))
    .slice(0, 5)
  const thisWeek = upcoming.filter((w) => withinWeek(w.startTime)).length
  // Upcoming classes per course, for the course list
  const perCourse = new Map<number, number>()
  for (const w of active) {
    const cid = parseRelId(w.course)
    if (cid !== null) perCourse.set(cid, (perCourse.get(cid) ?? 0) + 1)
  }
  const firstName = (user.name || user.username).split(' ')[0]
  const nextCourse = next?.course && typeof next.course === 'object' ? next.course.title : null

  return (
    <>
      <PageHeader
        title={`Welcome, ${firstName}`}
        subtitle="Plan courses and classes, then go live with your students."
        actions={
          <>
            <Link className="btn btn-secondary" href="/teacher/courses/new">
              New course
            </Link>
            <Link className="btn btn-primary" href="/teacher/classes/new">
              New class
            </Link>
          </>
        }
      />

      <div className="teacher-home">
        {next ? (
          <section className="next-class on-board" aria-labelledby="next-class-title">
            <div>
              <div className="next-class-title">
                <h2 id="next-class-title">{next.title}</h2>
                {next.status === 'live' ? <StatusPill status="live" /> : null}
              </div>
              <p>
                {next.status === 'live' ? 'Started ' : 'Starts '}
                <LocalTime iso={next.startTime} /> · {next.duration} min
                {nextCourse ? ` · ${nextCourse}` : ''}
              </p>
            </div>
            <Link
              className="btn btn-lg btn-secondary"
              href={next.status === 'live' ? `/live/${next.id}` : `/teacher/classes/${next.id}`}
            >
              {next.status === 'live' ? 'Enter class' : 'Open class'}
            </Link>
          </section>
        ) : null}

        {pending > 0 ? (
          <div className="alert alert-warning teacher-callout">
            <IconInbox />
            <span>
              {pending === 1 ? '1 student is' : `${pending} students are`} waiting for you to
              approve their enrollment.
            </span>
            <Link className="btn btn-sm btn-secondary" href="/teacher/requests">
              Review ({pending})
            </Link>
          </div>
        ) : null}

        <StatGrid label="Your teaching at a glance">
          <StatTile
            label="Upcoming classes"
            value={upcoming.length + (live ? 1 : 0)}
            note="All classes"
            href="/teacher/classes"
          />
          <StatTile
            label="In the next 7 days"
            value={thisWeek}
            note="See schedule"
            href="/teacher/classes"
          />
          <StatTile
            label="Waiting requests"
            value={pending}
            note={pending ? 'Review requests' : 'Past requests'}
            href={pending ? '/teacher/requests' : '/teacher/requests?show=approved'}
          />
          <StatTile
            label="Courses"
            value={courses.length}
            note="Your courses"
            href="/teacher/courses"
          />
        </StatGrid>

        <div className="split">
          <div>
            <Section
              title="Coming up"
              action={
                <Link className="btn btn-quiet btn-sm" href="/teacher/classes">
                  All classes
                </Link>
              }
            >
              {later.length ? (
                <ul className="rows">
                  {later.map((w) => (
                    <ClassRow key={w.id} webinar={w} />
                  ))}
                </ul>
              ) : (
                <EmptyState icon={<IconLive />} title="Nothing else on the calendar">
                  {next
                    ? 'Your next class is above. Classes you schedule after it show up here.'
                    : 'Create a class, pick a time and who can join. Students see it once it is scheduled.'}
                </EmptyState>
              )}
            </Section>
            {drafts.length ? (
              <Section
                title="Drafts"
                action={
                  <Link className="btn btn-quiet btn-sm" href="/teacher/classes?show=drafts">
                    All drafts
                  </Link>
                }
              >
                <ul className="rows">
                  {drafts.map((w) => (
                    <ClassRow key={w.id} webinar={w} />
                  ))}
                </ul>
              </Section>
            ) : null}
          </div>

          <Section
            title="Your courses"
            action={
              <Link className="btn btn-quiet btn-sm" href="/teacher/courses">
                All courses
              </Link>
            }
          >
            {courses.length ? (
              <ul className="rows">
                {courses.slice(0, 6).map((c) => {
                  const thumb = mediaUrl(c.thumbnail)
                  const n = perCourse.get(c.id) ?? 0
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
                          <p className="meta">
                            {n
                              ? `${n} upcoming ${n === 1 ? 'class' : 'classes'}`
                              : 'No upcoming classes'}
                          </p>
                        </div>
                        <IconChevronRight className="row-chevron" />
                      </Link>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <EmptyState
                icon={<IconCourse />}
                title="No courses yet"
                action={
                  <Link className="btn btn-sm btn-secondary" href="/teacher/courses/new">
                    Create a course
                  </Link>
                }
              >
                Courses group many classes under one title, with one set of students.
              </EmptyState>
            )}
          </Section>
        </div>
      </div>
    </>
  )
}
