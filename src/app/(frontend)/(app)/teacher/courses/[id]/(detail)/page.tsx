import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { ClassRow } from '@/collections/Webinars/components/ClassRow'
import { EnrollmentActions } from '@/collections/Enrollments/components/EnrollmentActions'
import { GateView } from '@/components/GateView'
import { StatusPill } from '@/components/StatusPill'
import { EmptyState } from '@/components/ui/EmptyState'
import { IconLive, IconPlus } from '@/components/ui/icons'
import { PageHeader } from '@/components/ui/PageHeader'
import { Panel } from '@/components/ui/Panel'
import { getRequest } from '@/lib/request'
import { requireTeacher } from '@/utilities/requireTeacher'
import { getPayloadClient } from '@/utilities/getPayloadClient'
import { activeEnrollmentWhere } from '@/utilities/activeEnrollmentWhere'
import { parseRelId } from '@/utilities/parseRelId'
import { getMyCourses } from '@/utilities/getMyCourses'
import { getMyWebinars } from '@/utilities/getMyWebinars'
import { getPeople } from '@/utilities/getPeople'
import { personLabel } from '@/utilities/personLabel'
import { mediaUrl } from '@/utilities/mediaUrl'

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
          where: { and: [{ course: { equals: course.id } }, activeEnrollmentWhere(user)] },
          sort: '-createdAt',
          limit: 300,
          depth: 0,
          pagination: false,
          req,
          overrideAccess: false,
        })
      : null,
  ])

  const teacherId = parseRelId(course.teacher)
  const coHostIds = (course.coHosts ?? []).map(parseRelId)
  const selectedIds = (course.selectedStudents ?? []).map(parseRelId)
  const people = await getPeople([
    teacherId,
    ...coHostIds,
    ...selectedIds,
    ...(enrollments?.docs ?? []).map((e) => parseRelId(e.student)),
  ])
  const thumb = mediaUrl(course.thumbnail)
  const waiting = (enrollments?.docs ?? []).filter((e) => e.status === 'pending').length

  return (
    <>
      <PageHeader
        back={{ href: '/teacher/courses', label: 'All courses' }}
        title={course.title}
        subtitle={`${classes.length} ${classes.length === 1 ? 'class' : 'classes'} · ${accessText[course.accessMode]}`}
        actions={
          <Link className="btn btn-secondary" href={`/teacher/courses/${course.id}/edit`}>
            Edit course
          </Link>
        }
      />

      <div className="split detail-split">
        <div className="stack">
          <Panel
            title="Classes"
            flush
            actions={
              <Link
                className="btn btn-sm btn-primary"
                href={`/teacher/classes/new?course=${course.id}`}
              >
                <IconPlus />
                Add a class
              </Link>
            }
          >
            {classes.length ? (
              <ul className="rows">
                {classes.map((w) => (
                  <ClassRow key={w.id} webinar={w} showCourse={false} />
                ))}
              </ul>
            ) : (
              <EmptyState bare icon={<IconLive />} title="No classes in this course yet">
                Classes you add here use the course&rsquo;s students unless you pick others.
              </EmptyState>
            )}
          </Panel>

          {enrollments ? (
            <Panel
              title="Enrollment requests"
              flush
              actions={waiting ? <span className="panel-count">{waiting} waiting</span> : undefined}
            >
              {enrollments.docs.length ? (
                <ul className="rows">
                  {enrollments.docs.map((e) => (
                    <li key={e.id} className="row no-thumb request-row">
                      <div>
                        <h3>{personLabel(people.get(parseRelId(e.student) ?? -1))}</h3>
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
                <p className="panel-note">
                  No requests yet. Students can ask to join once the course has classes.
                </p>
              )}
            </Panel>
          ) : null}
        </div>

        <aside className="stack">
          <Panel title="Details">
            <div className="stack detail-facts">
              {thumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="class-hero-thumb" src={thumb} alt="" />
              ) : null}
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
              {course.description ? <p className="prose-small">{course.description}</p> : null}
            </div>
          </Panel>
        </aside>
      </div>
    </>
  )
}
