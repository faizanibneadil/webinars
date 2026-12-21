import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import React from 'react'

import { AutoRefresh } from '@/components/AutoRefresh'
import { EnrollButton } from '@/collections/Enrollments/components/EnrollButton'
import { JoinPanel, startsSoon } from '@/collections/Webinars/components/JoinPanel'
import { LocalTime } from '@/components/LocalTime'
import { StatusPill } from '@/components/StatusPill'
import { DateBlock } from '@/components/ui/DateBlock'
import { EmptyState } from '@/components/ui/EmptyState'
import { IconCalendar } from '@/components/ui/icons'
import { PageHeader } from '@/components/ui/PageHeader'
import { Panel } from '@/components/ui/Panel'
import { getMyEnrollments } from '@/utilities/getMyEnrollments'
import { canJoinClass } from '@/utilities/canJoinClass'
import { hasCourseAccess } from '@/utilities/hasCourseAccess'
import { enrollState } from '@/utilities/enrollState'
import { isUpcoming } from '@/utilities/isUpcoming'
import { findClasses } from '@/utilities/findClasses'
import { findCourses } from '@/utilities/findCourses'
import { coursePreview } from '@/utilities/coursePreview'
import { isSoon } from '@/utilities/isSoon'
import { getPayloadClient } from '@/utilities/getPayloadClient'
import { parseRelId } from '@/utilities/parseRelId'
import { getPeople } from '@/utilities/getPeople'
import { personLabel } from '@/utilities/personLabel'
import { mediaUrl } from '@/utilities/mediaUrl'
import { requireStudent } from '@/utilities/requireStudent'
import { StudentRow } from '@/components/StudentRow'
import { StudentClassRow } from '@/collections/Webinars/components/StudentClassRow'
import { DetailLayout } from '@/components/DetailLayout'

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
  const teacherIds = [parseRelId(course.teacher), ...(course.coHosts ?? []).map(parseRelId)]
  const [preview, people] = await Promise.all([
    access
      ? Promise.resolve([])
      : coursePreview(payload, course.id).then((list) => list.filter((p) => !visibleIds.has(p.id))),
    getPeople(teacherIds),
  ])

  const upcoming = classes
    .filter((w) => isUpcoming(w))
    .sort((a, b) =>
      a.status === 'live' && b.status !== 'live'
        ? -1
        : b.status === 'live' && a.status !== 'live'
          ? 1
          : a.startTime < b.startTime
            ? -1
            : 1,
    )
  const past = classes.filter((w) => !isUpcoming(w) && w.status !== 'cancelled').reverse()
  const teachers = teacherIds
    .map((t) => people.get(t ?? -1))
    .filter(Boolean)
    .map((p) => personLabel(p))
  const thumb = mediaUrl(course.thumbnail)
  const comingUp =
    upcoming.length + preview.filter((p) => p.status === 'scheduled' || p.status === 'live').length

  // Board hero only for a class of this course that is live or about to start
  const now = upcoming.find((w) => canJoinClass(w, mine) && (w.status === 'live' || startsSoon(w)))

  return (
    <>
      {now && isSoon(now) ? <AutoRefresh /> : null}
      <PageHeader
        back={
          access
            ? { href: '/student/classes', label: 'My classes' }
            : { href: '/student/browse?type=courses', label: 'All courses' }
        }
        title={course.title}
        badge={state && state !== 'none' ? <StatusPill status={state.status} /> : null}
      />

      {now ? (
        <JoinPanel
          webinar={now}
          teacher={
            personLabel(people.get(parseRelId(now.host) ?? -1)) || teachers[0] || 'Your teacher'
          }
        />
      ) : null}

      <DetailLayout
        main={
          <>
            {course.description ? (
              <Panel title="About this course">
                <p className="prose">{course.description}</p>
              </Panel>
            ) : null}

            <Panel title="Classes" flush>
              {upcoming.length || preview.length ? (
                <ul className="rows">
                  {upcoming.map((w) => {
                    const ok = canJoinClass(w, mine)
                    const live = w.status === 'live' && ok
                    return (
                      <StudentClassRow
                        key={w.id}
                        webinar={w}
                        showCourse={false}
                        href={live ? `/live/${w.id}` : undefined}
                        badge={ok ? undefined : <span className="access-note">Needs approval</span>}
                        action={
                          live ? <span className="btn btn-secondary btn-sm">Join</span> : undefined
                        }
                      />
                    )
                  })}
                  {preview.map((p) => (
                    <StudentRow
                      key={p.id}
                      locked
                      lead={<DateBlock iso={p.startTime} live={p.status === 'live'} />}
                      title={p.title}
                      meta={
                        <>
                          <LocalTime iso={p.startTime} /> · {p.duration} min
                        </>
                      }
                      badge={
                        p.status === 'live' || p.status === 'ended' ? (
                          <StatusPill status={p.status} />
                        ) : (
                          <span className="access-note">After you join</span>
                        )
                      }
                    />
                  ))}
                </ul>
              ) : (
                <EmptyState bare icon={<IconCalendar />} title="No classes scheduled yet">
                  New classes of this course show up here as the teacher adds them.
                </EmptyState>
              )}
            </Panel>

            {past.length ? (
              <Panel title="Earlier classes" flush>
                <ul className="rows">
                  {past.map((w) => (
                    <StudentClassRow key={w.id} webinar={w} showCourse={false} />
                  ))}
                </ul>
              </Panel>
            ) : null}
          </>
        }
        aside={
          <Panel title="Details">
            {thumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="detail-thumb" src={thumb} alt="" />
            ) : null}
            <dl className="facts">
              <dt>{teachers.length > 1 ? 'Teachers' : 'Teacher'}</dt>
              <dd>{teachers.join(', ') || 'A teacher'}</dd>
              <dt>Coming up</dt>
              <dd>
                {comingUp === 0 ? 'None yet' : comingUp === 1 ? '1 class' : `${comingUp} classes`}
              </dd>
              <dt>Who can join</dt>
              <dd>
                {course.accessMode === 'enrollment'
                  ? 'The teacher approves each student'
                  : course.accessMode === 'selected'
                    ? 'Students the teacher picked'
                    : 'Every student'}
              </dd>
            </dl>
            <div className="detail-enroll">
              {access ? (
                <p>
                  You are in this course. When a class goes live, a Join button shows here and in My
                  classes.
                </p>
              ) : state ? (
                <EnrollButton kind="course" targetId={course.id} state={state} />
              ) : null}
            </div>
          </Panel>
        }
      />
    </>
  )
}
