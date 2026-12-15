import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { checkIsAdmin } from '@/access'
import { ClassControls } from '@/components/teacher/ClassControls'
import { EnrollmentActions } from '@/components/teacher/EnrollmentActions'
import { GateView } from '@/components/teacher/GateView'
import { LetBackIn } from '@/components/teacher/LetBackIn'
import { LocalTime } from '@/components/teacher/LocalTime'
import { RecordingsPanel } from '@/components/teacher/RecordingsPanel'
import { StatusPill } from '@/components/teacher/StatusPill'
import { displayStatus } from '@/lib/studentData'
import { isRealtimeConfigured } from '@/realtime/client'
import { listImportJobs } from '@/realtime/recordings'
import { getRequest } from '@/lib/request'
import {
  getMyWebinars,
  getPayloadClient,
  getPeople,
  mediaUrl,
  personLabel,
  relId,
  requireTeacher,
} from '@/lib/teacher'

export const metadata: Metadata = { title: 'Class' }
export const dynamic = 'force-dynamic'

const accessText: Record<string, string> = {
  all: 'All logged-in students',
  selected: 'Only students you picked',
  enrollment: 'Students you approve',
  course: 'Same as the course',
}

const minutesBetween = (a: string, b?: string | null) => {
  const end = b ? new Date(b).getTime() : Date.now()
  return Math.max(0, Math.round((end - new Date(a).getTime()) / 60_000))
}

export default async function ClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const gate = await requireTeacher(`/teacher/classes/${id}`)
  if (!gate.ok) return <GateView gate={gate} />
  const { user } = gate
  const num = Number(id)
  if (!Number.isInteger(num) || num <= 0) notFound()

  const [w] = await getMyWebinars(user, {
    extra: { id: { equals: num } },
    limit: 1,
  })
  if (!w) notFound()

  const payload = await getPayloadClient()
  const req = await getRequest(user)
  const attendanceOn = Boolean(w.features?.attendance)
  const [recordings, imports, enrollments, attendance] = await Promise.all([
    payload.find({
      collection: 'media',
      where: { webinar: { equals: w.id } },
      sort: '-createdAt',
      limit: 100,
      depth: 0,
      pagination: false,
      req,
      overrideAccess: false,
    }),
    listImportJobs(payload, w.id),
    w.accessMode === 'enrollment'
      ? payload.find({
          collection: 'enrollments',
          where: { webinar: { equals: w.id } },
          sort: '-createdAt',
          limit: 200,
          depth: 0,
          pagination: false,
          req,
          overrideAccess: false,
        })
      : null,
    attendanceOn
      ? payload.find({
          collection: 'attendance',
          where: { webinar: { equals: w.id } },
          sort: 'joinedAt',
          limit: 1000,
          depth: 0,
          pagination: false,
          req,
          overrideAccess: false,
        })
      : null,
  ])

  const hostId = relId(w.host)
  const coHostIds = (w.coHosts ?? []).map(relId)
  const selectedIds = (w.selectedStudents ?? []).map(relId)
  const removedIds = (w.removedStudents ?? []).map(relId).filter((v): v is number => v !== null)
  const people = await getPeople([
    ...removedIds,
    hostId,
    ...coHostIds,
    ...selectedIds,
    ...(enrollments?.docs ?? []).map((e) => relId(e.student)),
    ...(attendance?.docs ?? []).map((a) => relId(a.student)),
  ])

  // Attendance: one line per student, all their joins added up
  type Line = {
    id: number
    first: string
    last: string | null
    minutes: number
    joins: number
    inClass: boolean
  }
  const lines = new Map<number, Line>()
  for (const a of attendance?.docs ?? []) {
    const sid = relId(a.student)
    if (sid === null) continue
    const line = lines.get(sid) ?? {
      id: sid,
      first: a.joinedAt,
      last: null,
      minutes: 0,
      joins: 0,
      inClass: false,
    }
    line.minutes += minutesBetween(a.joinedAt, a.leftAt)
    line.joins += 1
    if (!a.leftAt) line.inClass = true
    else if (!line.last || a.leftAt > line.last) line.last = a.leftAt
    lines.set(sid, line)
  }

  const thumb = mediaUrl(w.thumbnail)
  const course = w.course && typeof w.course === 'object' ? w.course : null
  const canDelete = checkIsAdmin(user) || hostId === user.id
  const pendingRequests = (enrollments?.docs ?? []).filter((e) => e.status === 'pending')

  return (
    <>
      <Link className="back-link" href="/teacher/classes">
        ← All classes
      </Link>
      <div className="page-head">
        <div>
          <div style={{ marginBottom: '0.6rem' }}>
            <StatusPill status={displayStatus(w)} />
          </div>
          <h1>{w.title}</h1>
          <p>
            <LocalTime iso={w.startTime} /> · {w.duration} min
            {course ? (
              <>
                {' · '}
                <Link className="link" href={`/teacher/courses/${course.id}`}>
                  {course.title}
                </Link>
              </>
            ) : null}
          </p>
        </div>
      </div>

      <div className="split">
        <div className="stack">
          <section className="panel stack">
            <h2 style={{ fontSize: '1.25rem' }}>Class controls</h2>
            <ClassControls
              id={w.id}
              status={w.status}
              realtimeReady={isRealtimeConfigured()}
              canDelete={canDelete}
            />
          </section>

          <RecordingsPanel
            webinarId={w.id}
            realtimeReady={isRealtimeConfigured()}
            imports={imports.map((i) => ({
              recordingId: i.recordingId,
              status: i.status,
              progress: i.progress,
              lastError: i.lastError,
            }))}
            recordings={recordings.docs.map((m) => ({
              id: m.id,
              title: m.alt || m.filename || `Recording ${m.id}`,
              url: m.url ?? null,
              showToStudents: Boolean(m.showToStudents),
              seconds: m.recordingDuration ?? null,
              createdAt: m.createdAt,
            }))}
          />

          {attendanceOn ? (
            <section className="panel stack">
              <div className="section-title" style={{ marginBottom: 0 }}>
                <h2>Attendance</h2>
                <span className="small muted">
                  {lines.size} {lines.size === 1 ? 'student' : 'students'}
                </span>
              </div>
              {lines.size ? (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th scope="col">Student</th>
                        <th scope="col">First joined</th>
                        <th scope="col">Left</th>
                        <th scope="col">Time in class</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...lines.values()].map((l) => (
                        <tr key={l.id}>
                          <td>{personLabel(people.get(l.id))}</td>
                          <td>
                            <LocalTime iso={l.first} mode="time" />
                          </td>
                          <td>
                            {l.inClass ? 'Still in class' : <LocalTime iso={l.last} mode="time" />}
                          </td>
                          <td>
                            {l.minutes} min{l.joins > 1 ? ` (${l.joins} joins)` : ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted small">
                  Students who join the live class are listed here with how long they stayed.
                </p>
              )}
            </section>
          ) : null}
        </div>

        <div className="stack">
          <section className="panel stack">
            {thumb ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="class-hero-thumb" src={thumb} alt="" />
            ) : null}
            <h2 style={{ fontSize: '1.25rem' }}>Details</h2>
            <dl className="facts">
              {w.topic ? (
                <>
                  <dt>Topic</dt>
                  <dd>{w.topic}</dd>
                </>
              ) : null}
              <dt>Host</dt>
              <dd>{personLabel(people.get(hostId ?? -1))}</dd>
              <dt>Co-hosts</dt>
              <dd>
                {coHostIds.length
                  ? coHostIds.map((cid) => personLabel(people.get(cid ?? -1))).join(', ')
                  : 'None'}
              </dd>
              <dt>Who can join</dt>
              <dd>{accessText[w.accessMode]}</dd>
              <dt>In class</dt>
              <dd>
                {[
                  w.features?.whiteboard ? 'Whiteboard' : null,
                  w.features?.chat ? 'Chat' : null,
                  w.features?.autoRecording ? 'Auto recording' : null,
                  w.features?.attendance ? 'Attendance' : null,
                ]
                  .filter(Boolean)
                  .join(', ') || 'Video only'}
              </dd>
            </dl>
            {w.description ? (
              <p className="small" style={{ whiteSpace: 'pre-line' }}>
                {w.description}
              </p>
            ) : null}
          </section>

          {w.accessMode === 'selected' ? (
            <section className="panel stack">
              <h2 style={{ fontSize: '1.25rem' }}>Students ({selectedIds.length})</h2>
              {selectedIds.length ? (
                <p className="small">
                  {selectedIds.map((sid) => personLabel(people.get(sid ?? -1))).join(', ')}
                </p>
              ) : (
                <p className="muted small">No students picked yet. Edit the class to add some.</p>
              )}
            </section>
          ) : null}

          {removedIds.length ? (
            <section className="panel stack">
              <h2 style={{ fontSize: '1.25rem' }}>Removed from the live room</h2>
              <p className="muted small">
                These students cannot join this class until you let them back in.
              </p>
              <ul className="rows" style={{ border: 0 }}>
                {removedIds.map((sid) => (
                  <li key={sid} className="row no-thumb" style={{ paddingInline: 0 }}>
                    <div>
                      <h3>{personLabel(people.get(sid))}</h3>
                    </div>
                    <div className="side">
                      <LetBackIn webinarId={w.id} userId={sid} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {enrollments ? (
            <section className="panel stack">
              <h2 style={{ fontSize: '1.25rem' }}>
                Enrollment requests
                {pendingRequests.length ? ` (${pendingRequests.length} waiting)` : ''}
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
                <p className="muted small">
                  No requests yet. Students can ask to join once the class is scheduled.
                </p>
              )}
            </section>
          ) : null}
        </div>
      </div>
    </>
  )
}
