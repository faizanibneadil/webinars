import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { AutoRefresh } from '@/components/student/AutoRefresh'
import { EnrollButton } from '@/components/student/EnrollButton'
import { JoinPanel } from '@/components/student/JoinPanel'
import { LocalTime } from '@/components/teacher/LocalTime'
import { IconRecording } from '@/components/ui/icons'
import { formatSeconds } from '@/lib/duration'
import { getPayloadClient, requireStudent } from '@/lib/student'
import {
  canJoinClass,
  enrollState,
  findClasses,
  findMyAttendance,
  findRecordings,
  formatMinutes,
  getMyEnrollments,
  isSoon,
} from '@/lib/studentData'
import { getPeople, personLabel, relId } from '@/lib/teacher'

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
  const [recordings, attendance] = await Promise.all([
    canJoin ? findRecordings(payload, user, { webinarId: w.id }) : Promise.resolve([]),
    w.features?.attendance ? findMyAttendance(payload, user) : Promise.resolve([]),
  ])
  const myTime = attendance.find((a) => a.webinar.id === w.id)

  const hostId = relId(w.host)
  const coHostIds = (w.coHosts ?? []).map(relId)
  const people = await getPeople([hostId, ...coHostIds])
  const teacher = personLabel(people.get(hostId ?? -1))
  const coHosts = coHostIds
    .map((c) => people.get(c ?? -1))
    .filter(Boolean)
    .map((p) => personLabel(p))
  const course = w.course && typeof w.course === 'object' ? w.course : null

  const soon = isSoon(w)

  return (
    <>
      {soon && canJoin ? <AutoRefresh /> : null}
      {canJoin ? (
        <Link className="back-link" href="/student/classes">
          ← My classes
        </Link>
      ) : (
        <Link className="back-link" href="/student/browse">
          ← Browse classes
        </Link>
      )}
      <div className="stack" style={{ gap: '2rem' }}>
        <JoinPanel webinar={w} canJoin={canJoin} teacher={teacher} asTitle>
          {state ? (
            w.status === 'scheduled' || w.status === 'live' ? (
              <EnrollButton kind="webinar" targetId={w.id} state={state} dark />
            ) : null
          ) : null}
        </JoinPanel>

        <div className={w.description || canJoin ? 'split' : undefined}>
          {w.description || canJoin ? (
            <section className="stack" style={{ gap: '2rem' }}>
              {w.description ? (
                <div>
                  <h2 style={{ fontSize: '1.25rem', marginBottom: '0.75rem' }}>About this class</h2>
                  <p className="prose">{w.description}</p>
                </div>
              ) : null}

              {canJoin ? (
                <div>
                  <div className="section-title">
                    <h2>Recordings</h2>
                  </div>
                  {recordings.length ? (
                    <ul className="rows">
                      {recordings.map((m, i) => (
                        <li key={m.id}>
                          <Link className="row row-link" href={`/student/recordings/${m.id}`}>
                            <span className="thumb">
                              <IconRecording />
                            </span>
                            <div>
                              <h3>
                                {recordings.length > 1
                                  ? `Part ${recordings.length - i}`
                                  : 'Class recording'}
                              </h3>
                              <p className="meta">
                                <LocalTime iso={m.createdAt} mode="date" />
                                {formatSeconds(m.recordingDuration)
                                  ? ` · ${formatSeconds(m.recordingDuration)}`
                                  : ''}
                              </p>
                            </div>
                            <span className="link small">Watch</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted small">
                      {w.status === 'ended'
                        ? 'No recording has been shared for this class yet.'
                        : 'If the teacher shares a recording, you can watch it here after the class.'}
                    </p>
                  )}
                </div>
              ) : null}
            </section>
          ) : null}

          <aside className="panel">
            <dl className="facts">
              <dt>When</dt>
              <dd>
                <LocalTime iso={w.startTime} />
              </dd>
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
              <dt>Length</dt>
              <dd>{w.duration} min</dd>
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
                  <dt>Your attendance</dt>
                  <dd>
                    {myTime
                      ? `${formatMinutes(myTime.minutes)}${myTime.inClass ? ', in class now' : ''}`
                      : w.status === 'ended'
                        ? 'You did not join'
                        : 'Tracked for this class'}
                  </dd>
                </>
              ) : null}
            </dl>
          </aside>
        </div>
      </div>
    </>
  )
}
