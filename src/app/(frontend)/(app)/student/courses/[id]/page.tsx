import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { EnrollButton } from '@/components/student/EnrollButton'
import { StudentClassRow } from '@/components/student/parts'
import { LocalTime } from '@/components/teacher/LocalTime'
import { StatusPill } from '@/components/teacher/StatusPill'
import { getPayloadClient, requireStudent } from '@/lib/student'
import {
  canJoinClass,
  coursePreview,
  enrollState,
  findClasses,
  findCourses,
  getMyEnrollments,
  hasCourseAccess,
  isUpcoming,
} from '@/lib/studentData'
import { getPeople, mediaUrl, personLabel, relId } from '@/lib/teacher'

export const metadata: Metadata = { title: 'Course' }
export const dynamic = 'force-dynamic'

export default async function StudentCoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireStudent(`/student/courses/${id}`)
  const num = Number(id)
  if (!Number.isInteger(num) || num <= 0) notFound()

  const payload = await getPayloadClient()
  const [[course], mine, classes] = await Promise.all([
    findCourses(payload, user, { where: { id: { equals: num } }, limit: 1 }),
    getMyEnrollments(payload, user),
    // Read with the student's own access rules, so nothing leaks if the course is hidden
    findClasses(payload, user, { where: { course: { equals: num } }, limit: 300 }),
  ])
  if (!course) notFound()

  const access = hasCourseAccess(course, mine)
  const state = enrollState('course', course, mine)
  // Without access yet: also list the course's own classes (title and time only)
  const visibleIds = new Set(classes.map((w) => w.id))
  const preview = access
    ? []
    : (await coursePreview(payload, course.id)).filter((p) => !visibleIds.has(p.id))

  const upcoming = classes.filter((w) => isUpcoming(w))
  const past = classes.filter((w) => !isUpcoming(w) && w.status !== 'cancelled').reverse()
  const teacherIds = [relId(course.teacher), ...(course.coHosts ?? []).map(relId)]
  const people = await getPeople(teacherIds)
  const teachers = teacherIds
    .map((t) => people.get(t ?? -1))
    .filter(Boolean)
    .map((p) => personLabel(p))
  const thumb = mediaUrl(course.thumbnail)

  return (
    <>
      <Link className="back-link" href="/student/browse?type=courses">
        ← All courses
      </Link>
      <div className="page-head">
        <div>
          <h1>{course.title}</h1>
          <p>Taught by {teachers.join(', ') || 'a teacher'}</p>
        </div>
      </div>

      <div className="split">
        <section className="stack" style={{ gap: '2rem' }}>
          {course.description ? <p className="prose">{course.description}</p> : null}

          <div>
            <div className="section-title">
              <h2>Coming up</h2>
            </div>
            {upcoming.length ? (
              <ul className="rows">
                {upcoming.map((w) => (
                  <StudentClassRow
                    key={w.id}
                    webinar={w}
                    showCourse={false}
                    href={
                      w.status === 'live' && canJoinClass(w, mine) ? `/live/${w.id}` : undefined
                    }
                    side={
                      !canJoinClass(w, mine) ? (
                        <span className="access-note">Needs approval</span>
                      ) : w.status === 'live' ? (
                        <span className="btn btn-primary btn-sm">Join class</span>
                      ) : undefined
                    }
                  />
                ))}
              </ul>
            ) : null}
            {preview.length ? (
              <ul className="rows" style={{ marginTop: upcoming.length ? '1rem' : 0 }}>
                {preview.map((p) => (
                  <li key={p.id} className="row no-thumb is-locked">
                    <div>
                      <h3>{p.title}</h3>
                      <p className="meta">
                        <LocalTime iso={p.startTime} /> · {p.duration} min
                      </p>
                    </div>
                    <div className="side">
                      {p.status === 'live' || p.status === 'ended' ? (
                        <StatusPill status={p.status} />
                      ) : (
                        <span className="access-note">After you join the course</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
            {!upcoming.length && !preview.length ? (
              <p className="muted small">No classes are scheduled in this course yet.</p>
            ) : null}
          </div>

          {past.length ? (
            <div>
              <div className="section-title">
                <h2>Earlier classes</h2>
              </div>
              <ul className="rows">
                {past.map((w) => (
                  <StudentClassRow key={w.id} webinar={w} showCourse={false} />
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        <aside className="panel stack">
          {thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="class-hero-thumb" src={thumb} alt="" />
          ) : null}
          <h2 style={{ fontSize: '1.25rem' }}>
            {access ? 'You are in this course' : 'Join this course'}
          </h2>
          {access ? (
            <p className="muted small">
              You can join every class of this course that is open to course students. A Join button
              shows here and in My classes when the class is live.
            </p>
          ) : (
            <>
              <p className="muted small">
                The teacher approves who joins. After approval, the course&apos;s classes show up in
                My classes.
              </p>
              {state ? <EnrollButton kind="course" targetId={course.id} state={state} /> : null}
            </>
          )}
        </aside>
      </div>
    </>
  )
}
