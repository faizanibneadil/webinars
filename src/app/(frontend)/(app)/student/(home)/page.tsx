import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { TeacherRequest } from '@/collections/Users/components/TeacherRequest'
import { AutoRefresh } from '@/components/AutoRefresh'
import { JoinPanel } from '@/collections/Webinars/components/JoinPanel'
import { LocalTime } from '@/components/LocalTime'
import { StatusPill } from '@/components/StatusPill'
import { EmptyState } from '@/components/ui/EmptyState'
import { IconCalendar, IconRecording } from '@/components/ui/icons'
import { PageHeader } from '@/components/ui/PageHeader'
import { Section } from '@/components/ui/Section'
import { getMyEnrollments } from '@/utilities/getMyEnrollments'
import { findUpcomingClasses } from '@/utilities/findUpcomingClasses'
import { pickUpcoming } from '@/utilities/pickUpcoming'
import { findRecordings } from '@/utilities/findRecordings'
import { isSoon } from '@/utilities/isSoon'
import { getPayloadClient } from '@/utilities/getPayloadClient'
import { parseRelId } from '@/utilities/parseRelId'
import { getPeople } from '@/utilities/getPeople'
import { personLabel } from '@/utilities/personLabel'
import { requireStudent } from '@/utilities/requireStudent'
import { StudentRow } from '@/components/StudentRow'
import { StudentClassRow } from '@/collections/Webinars/components/StudentClassRow'
import { RecordingRow } from '@/collections/Media/components/RecordingRow'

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
  const later = upcoming.slice(1, 6)
  const people = await getPeople(next ? [parseRelId(next.host)] : [])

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
      <PageHeader
        title={`Hi ${firstName}`}
        actions={
          <Link className="btn btn-secondary" href="/student/browse">
            Browse classes
          </Link>
        }
      />

      {next ? (
        <JoinPanel webinar={next} teacher={personLabel(people.get(parseRelId(next.host) ?? -1))} />
      ) : null}

      <div className="home-grid">
        <div className="home-main">
          <Section
            title="Coming up"
            action={
              <Link className="btn btn-quiet btn-sm" href="/student/classes">
                All my classes
              </Link>
            }
          >
            {later.length ? (
              <ul className="rows">
                {later.map((w) => (
                  <StudentClassRow key={w.id} webinar={w} />
                ))}
              </ul>
            ) : (
              <div className="empty-compact">
                <EmptyState icon={<IconCalendar />} title="Nothing else on your calendar">
                  {next
                    ? 'Classes you join or get added to show up here.'
                    : 'Find a class or course to join. Classes your teachers add you to show up here too.'}
                </EmptyState>
              </div>
            )}
          </Section>

          <Section
            title="New recordings"
            action={
              <Link className="btn btn-quiet btn-sm" href="/student/recordings">
                All recordings
              </Link>
            }
          >
            {recordings.length ? (
              <ul className="rows">
                {recordings.map((m) => (
                  <RecordingRow key={m.id} media={m} />
                ))}
              </ul>
            ) : (
              <div className="empty-compact">
                <EmptyState icon={<IconRecording />} title="No recordings yet">
                  When a teacher shares a class recording with you, it shows up here.
                </EmptyState>
              </div>
            )}
          </Section>
        </div>

        <div className="home-aside">
          <Section title="Your requests">
            {requests.length ? (
              <ul className="rows">
                {requests.map((e) => {
                  const isCourse = Boolean(e.course && typeof e.course === 'object')
                  const target = (isCourse ? e.course : e.webinar) as {
                    id: number
                    title: string
                  }
                  return (
                    <StudentRow
                      key={e.id}
                      href={`/student/${isCourse ? 'courses' : 'classes'}/${target.id}`}
                      title={target.title}
                      meta={
                        <>
                          {isCourse ? 'Course' : 'Class'}, asked{' '}
                          <LocalTime iso={e.createdAt} mode="date" />
                        </>
                      }
                      badge={<StatusPill status={e.status} />}
                    />
                  )
                })}
              </ul>
            ) : (
              <p className="panel panel-note">
                Some classes need the teacher to approve you first. Your requests and their answers
                show up here.
              </p>
            )}
          </Section>
          {/* Asking to teach lives on /become-a-teacher (footer link); here only show its outcome */}
          {user.teacherStatus && user.teacherStatus !== 'none' ? (
            <TeacherRequest userId={user.id} status={user.teacherStatus} />
          ) : null}
        </div>
      </div>
    </>
  )
}
