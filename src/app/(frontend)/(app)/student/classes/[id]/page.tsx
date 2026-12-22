import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { AutoRefresh } from '@/components/AutoRefresh'
import { EnrollButton } from '@/collections/Enrollments/components/EnrollButton'
import { JoinPanel, startsSoon } from '@/collections/Webinars/components/JoinPanel'
import { LocalTime } from '@/components/LocalTime'
import { EmptyState } from '@/components/ui/EmptyState'
import { IconRecording } from '@/components/ui/icons'
import { PageHeader } from '@/components/ui/PageHeader'
import { Panel } from '@/components/ui/Panel'
import { getRequest } from '@/lib/request'
import { getMyEnrollments } from '@/utilities/getMyEnrollments'
import { canJoinClass } from '@/utilities/canJoinClass'
import { enrollState } from '@/utilities/enrollState'
import { findClasses } from '@/utilities/findClasses'
import { findRecordings } from '@/utilities/findRecordings'
import { missedOpenClass } from '@/utilities/missedOpenClass'
import { findMyNote } from '@/utilities/findMyNote'
import { findMyAttendance } from '@/utilities/findMyAttendance'
import { formatMinutes } from '@/utilities/formatMinutes'
import { isSoon } from '@/utilities/isSoon'
import { getPayloadClient } from '@/utilities/getPayloadClient'
import { parseRelId } from '@/utilities/parseRelId'
import { getPeople } from '@/utilities/getPeople'
import { personLabel } from '@/utilities/personLabel'
import { requireStudent } from '@/utilities/requireStudent'
import { ClassStatus } from '@/collections/Webinars/components/ClassStatus'
import { RecordingRow } from '@/collections/Media/components/RecordingRow'
import { DetailLayout } from '@/components/DetailLayout'

export const metadata: Metadata = { title: 'Class' }
export const dynamic = 'force-dynamic'

export default async function StudentClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireStudent(`/student/classes/${id}`)
  const num = Number(id)
  if (!Number.isInteger(num) || num <= 0) notFound()

  const payload = await getPayloadClient()
  const [[w], mine] = await Promise.all([
    findClasses(payload, user, { where: { id: { equals: num } }, limit: 1 }),
    getMyEnrollments(payload, user),
  ])
  if (!w) notFound()

  const canJoin = canJoinClass(w, mine)
  const state = enrollState('webinar', w, mine)
  const hostId = parseRelId(w.host)
  const coHostIds = (w.coHosts ?? []).map(parseRelId)
  const [recordings, attendance, people, missed, note] = await Promise.all([
    canJoin ? findRecordings(payload, user, { webinarId: w.id }) : Promise.resolve([]),
    w.features?.attendance ? findMyAttendance(payload, user) : Promise.resolve([]),
    getPeople([hostId, ...coHostIds]),
    canJoin ? missedOpenClass(user, w) : Promise.resolve(false),
    getRequest(user).then((req) => findMyNote(req, w.id)),
  ])
  const myTime = attendance.find((a) => a.webinar.id === w.id)

  const teacher = personLabel(people.get(hostId ?? -1))
  const coHosts = coHostIds
    .map((c) => people.get(c ?? -1))
    .filter(Boolean)
    .map((p) => personLabel(p))
  const course = w.course && typeof w.course === 'object' ? w.course : null
  const open = w.status === 'scheduled' || w.status === 'live'
  // Board hero only when the class is live or about to start
  const hero = canJoin && (w.status === 'live' || startsSoon(w))

  let enroll: React.ReactNode = null
  if (!canJoin && state && open)
    enroll = <EnrollButton kind="webinar" targetId={w.id} state={state} />
  else if (canJoin && w.status === 'scheduled' && !hero)
    enroll = <p>You can join this class. The Join button opens when your teacher starts it.</p>

  return (
    <>
      {isSoon(w) && canJoin ? <AutoRefresh /> : null}
      <PageHeader
        back={
          canJoin
            ? { href: '/student/classes', label: 'My classes' }
            : { href: '/student/browse', label: 'Browse classes' }
        }
        title={w.title}
        badge={<ClassStatus webinar={w} />}
        subtitle={
          <>
            <LocalTime iso={w.startTime} /> · {w.duration} min · {teacher}
          </>
        }
      />

      {hero ? <JoinPanel webinar={w} teacher={teacher} variant="detail" /> : null}

      <DetailLayout
        main={
          <>
            <Panel title="About this class">
              {w.description ? (
                <p className="prose">{w.description}</p>
              ) : (
                <p className="panel-note-inline">The teacher has not added a description.</p>
              )}
            </Panel>

            {note?.text?.trim() ? (
              <Panel title="My notes">
                <p className="max-w-[65ch] wrap-anywhere whitespace-pre-wrap">{note.text}</p>
              </Panel>
            ) : null}

            {canJoin ? (
              <Panel title="Recordings" flush>
                {recordings.length ? (
                  <ul className="rows">
                    {recordings.map((m, i) => (
                      <RecordingRow
                        key={m.id}
                        media={m}
                        title={
                          recordings.length > 1
                            ? `Part ${recordings.length - i}`
                            : 'Class recording'
                        }
                      />
                    ))}
                  </ul>
                ) : (
                  <EmptyState bare icon={<IconRecording />} title="No recording yet">
                    {w.status === 'ended'
                      ? missed
                        ? 'Recordings of this class are only for students who joined it.'
                        : 'No recording has been shared for this class yet.'
                      : missed
                        ? 'If the teacher shares a recording, students who join this class can watch it here.'
                        : 'If the teacher shares a recording, you can watch it here after the class.'}
                  </EmptyState>
                )}
              </Panel>
            ) : null}
          </>
        }
        aside={
          <Panel title="Details">
            <dl className="facts">
              <dt>When</dt>
              <dd>
                <LocalTime iso={w.startTime} />
              </dd>
              <dt>Length</dt>
              <dd>{w.duration} min</dd>
              {course ? (
                <>
                  <dt>Course</dt>
                  <dd>
                    <Link className="link" href={`/student/courses/${course.id}`}>
                      {course.title}
                    </Link>
                  </dd>
                </>
              ) : null}
              <dt>Teacher</dt>
              <dd>{teacher}</dd>
              {coHosts.length ? (
                <>
                  <dt>Also teaching</dt>
                  <dd>{coHosts.join(', ')}</dd>
                </>
              ) : null}
              {w.topic ? (
                <>
                  <dt>Topic</dt>
                  <dd>{w.topic}</dd>
                </>
              ) : null}
              <dt>In class</dt>
              <dd>
                {[
                  w.features?.whiteboard !== false ? 'Whiteboard' : null,
                  w.features?.chat !== false ? 'Chat' : null,
                  'Raise hand',
                ]
                  .filter(Boolean)
                  .join(', ')}
              </dd>
              {w.features?.attendance ? (
                <>
                  <dt>Your time</dt>
                  <dd>
                    {myTime
                      ? `${formatMinutes(myTime.minutes)}${myTime.inClass ? ', in class now' : ''}`
                      : w.status === 'ended'
                        ? 'You did not join'
                        : 'Attendance is tracked'}
                  </dd>
                </>
              ) : null}
            </dl>
            {enroll ? <div className="detail-enroll">{enroll}</div> : null}
          </Panel>
        }
      />
    </>
  )
}
