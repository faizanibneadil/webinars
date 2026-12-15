import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { checkIsAdmin } from '@/access'
import { ClassRow } from '@/components/teacher/ClassRow'
import { DeleteCourseButton } from '@/components/teacher/DeleteCourseButton'
import { EnrollmentActions } from '@/components/teacher/EnrollmentActions'
import { GateView } from '@/components/teacher/GateView'
import { StatusPill } from '@/components/teacher/StatusPill'
import { getRequest } from '@/lib/request'
import {
  getMyCourses,
  getMyWebinars,
  getPayloadClient,
  getPeople,
  mediaUrl,
  personLabel,
  relId,
  requireTeacher,
} from '@/lib/teacher'

export const metadata: Metadata = { title: 'Course' }
export const dynamic = 'force-dynamic'

const accessText: Record<string, string> = {
  all: 'All logged-in students',
  selected: 'Only students you picked',
  enrollment: 'Students you approve',
}

export default async function CoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const gate = await requireTeacher(`/teacher/courses/${id}`)
  if (!gate.ok) return <GateView gate={gate} />
  const { user } = gate
  const courses = await getMyCourses(user)
  const course = courses.find((c) => c.id === Number(id))
  if (!course) notFound()

  const payload = await getPayloadClient()
  const req = await getRequest(user)
  const [classes, enrollments] = await Promise.all([
    getMyWebinars(user, {
      courseIds: courses.map((c) => c.id),
      extra: { course: { equals: course.id } },
    }),
    course.accessMode === 'enrollment'
      ? payload.find({
          collection: 'enrollments',
          where: { course: { equals: course.id } },
          sort: '-createdAt',
          limit: 300,
          depth: 0,
          pagination: false,
          req,
          overrideAccess: false,
        })
      : null,
  ])

  const teacherId = relId(course.teacher)
  const coHostIds = (course.coHosts ?? []).map(relId)
  const selectedIds = (course.selectedStudents ?? []).map(relId)
  const people = await getPeople([
    teacherId,
    ...coHostIds,
    ...selectedIds,
    ...(enrollments?.docs ?? []).map((e) => relId(e.student)),
  ])
  const thumb = mediaUrl(course.thumbnail)
  const canDelete = checkIsAdmin(user) || teacherId === user.id
  const waiting = (enrollments?.docs ?? []).filter((e) => e.status === 'pending').length

  return (
    <>
      <Link className="back-link" href="/teacher/courses">
        ← All courses
      </Link>
      <div className="page-head">
        <div>
          <h1>{course.title}</h1>
          <p>
            {classes.length} {classes.length === 1 ? 'class' : 'classes'} ·{' '}
            {accessText[course.accessMode]}
          </p>
        </div>
        <div className="actions">
          <Link className="btn btn-primary" href={`/teacher/classes/new?course=${course.id}`}>
            Add a class
          </Link>
          <Link className="btn btn-ghost" href={`/teacher/courses/${course.id}/edit`}>
            Edit course
          </Link>
        </div>
      </div>

      <div className="split">
        <section>
          <div className="section-title">
            <h2>Classes</h2>
          </div>
          {classes.length ? (
            <ul className="rows">
              {classes.map((w) => (
                <ClassRow key={w.id} webinar={w} showCourse={false} />
              ))}
            </ul>
          ) : (
            <p className="muted small">No classes in this course yet.</p>
          )}
        </section>

        <div className="stack">
          <section className="panel stack">
            {thumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="class-hero-thumb" src={thumb} alt="" />
            ) : null}
            <h2 style={{ fontSize: '1.25rem' }}>Details</h2>
            <dl className="facts">
              <dt>Teacher</dt>
              <dd>{personLabel(people.get(teacherId ?? -1))}</dd>
              <dt>Co-hosts</dt>
              <dd>
                {coHostIds.length
                  ? coHostIds.map((c) => personLabel(people.get(c ?? -1))).join(', ')
                  : 'None'}
              </dd>
              <dt>Who can join</dt>
              <dd>{accessText[course.accessMode]}</dd>
              {course.accessMode === 'selected' ? (
                <>
                  <dt>Students</dt>
                  <dd>
                    {selectedIds.length
                      ? selectedIds.map((s) => personLabel(people.get(s ?? -1))).join(', ')
                      : 'None yet'}
                  </dd>
                </>
              ) : null}
            </dl>
            {course.description ? (
              <p className="small" style={{ whiteSpace: 'pre-line' }}>
                {course.description}
              </p>
            ) : null}
          </section>

          {enrollments ? (
            <section className="panel stack">
              <h2 style={{ fontSize: '1.25rem' }}>
                Enrollment requests{waiting ? ` (${waiting} waiting)` : ''}
              </h2>
              {enrollments.docs.length ? (
                <ul className="rows" style={{ border: 0 }}>
                  {enrollments.docs.map((e) => (
                    <li key={e.id} className="row no-thumb" style={{ paddingInline: 0 }}>
                      <div>
                        <h3>{personLabel(people.get(relId(e.student) ?? -1))}</h3>
                        <p className="meta">
                          <StatusPill status={e.status} />
                        </p>
                      </div>
                      <div className="side">
                        <EnrollmentActions id={e.id} status={e.status} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">No requests yet.</p>
              )}
            </section>
          ) : null}

          {canDelete ? (
            <section className="panel stack">
              <h2 style={{ fontSize: '1.25rem' }}>Delete course</h2>
              <p className="small muted">
                A course can only be deleted when it has no classes. Its enrollment requests are
                removed with it.
              </p>
              <DeleteCourseButton id={course.id} />
            </section>
          ) : null}
        </div>
      </div>
    </>
  )
}
