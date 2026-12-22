import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { checkIsAdmin } from '@/access/utilities'
import { ClassControls } from '@/collections/Webinars/components/ClassControls'
import { EnrollmentActions } from '@/collections/Enrollments/components/EnrollmentActions'
import { GateView } from '@/components/GateView'
import { LetBackIn } from '@/collections/Webinars/components/LetBackIn'
import { LocalTime } from '@/components/LocalTime'
import { RecordingsPanel } from '@/collections/Webinars/components/RecordingsPanel'
import { StatusPill } from '@/components/StatusPill'
import { Panel } from '@/components/ui/Panel'
import { getRequest } from '@/lib/request'
import { displayStatus } from '@/utilities/displayStatus'
import { requireTeacher } from '@/utilities/requireTeacher'
import { getPayloadClient } from '@/utilities/getPayloadClient'
import { activeEnrollmentWhere } from '@/utilities/activeEnrollmentWhere'
import { parseRelId } from '@/utilities/parseRelId'
import { getMyWebinars } from '@/utilities/getMyWebinars'
import { getPeople } from '@/utilities/getPeople'
import { personLabel } from '@/utilities/personLabel'
import { mediaUrl } from '@/utilities/mediaUrl'
import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { listImportJobs } from '@/lib/realtimekit/recordings/listImportJobs'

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
          where: { and: [{ webinar: { equals: w.id } }, activeEnrollmentWhere(user)] },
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

  const hostId = parseRelId(w.host)
  const coHostIds = (w.coHosts ?? []).map(parseRelId)
  const selectedIds = (w.selectedStudents ?? []).map(parseRelId)
  const removedIds = (w.removedStudents ?? [])
    .map(parseRelId)
    .filter((v): v is number => v !== null)
  const people = await getPeople([
    ...removedIds,
    hostId,
    ...coHostIds,
    ...selectedIds,
    ...(enrollments?.docs ?? []).map((e) => parseRelId(e.student)),
    ...(attendance?.docs ?? []).map((a) => parseRelId(a.student)),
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
    const sid = parseRelId(a.student)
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

  const status = displayStatus(w)
  const realtimeReady = isRealtimeConfigured()

  return (
    <>
      <ClassControls
        id={w.id}
        status={w.status}
        realtimeReady={realtimeReady}
        canDelete={canDelete}
        title={w.title}
        startTime={w.startTime}
        live={status === 'live'}
        badge={<StatusPill status={status} />}
        meta={
          <>
            <LocalTime iso={w.startTime} /> · {w.duration} min
            {course ? (
              <>
                {' · '}
                <Link className="link" href={`/teacher/courses/${course.id}`}>
                  {course.title}
                </Link>
              </>
            ) : null}
          </>
        }
      />

      <div className="split detail-split">
        <div className="stack">
          {w.description ? (
            <Panel title="About this class">
              <p className="prose-small">{w.description}</p>
            </Panel>
          ) : null}

          <RecordingsPanel
            webinarId={w.id}
            realtimeReady={realtimeReady}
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

          {enrollments ? (
            <Panel
              title="Enrollment requests"
              flush
              actions={
                pendingRequests.length ? (
                  <span className="panel-count">{pendingRequests.length} waiting</span>
                ) : undefined
              }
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
                  No requests yet. Students can ask to join once the class is scheduled.
                </p>
              )}
            </Panel>
          ) : null}

          {attendanceOn ? (
            <Panel
              title="Attendance"
              flush
              actions={
                <span className="panel-count">
                  {lines.size} {lines.size === 1 ? 'student' : 'students'}
                </span>
              }
            >
              {lines.size ? (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th scope="col">Student</th>
                        <th scope="col">First joined</th>
                        <th scope="col">Left</th>
                        <th scope="col" className="num">
                          Time in class
                        </th>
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
                          <td className="num">
                            {l.minutes} min{l.joins > 1 ? ` (${l.joins} joins)` : ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="panel-note">
                  Students who join the live class are listed here with how long they stayed.
                </p>
              )}
            </Panel>
          ) : null}

          {removedIds.length ? (
            <Panel title="Removed from the live room" flush>
              <p className="panel-note">
                These students cannot join this class until you let them back in.
              </p>
              <ul className="rows">
                {removedIds.map((sid) => (
                  <li key={sid} className="row no-thumb">
                    <div>
                      <h3>{personLabel(people.get(sid))}</h3>
                    </div>
                    <div className="side">
                      <LetBackIn webinarId={w.id} userId={sid} />
                    </div>
                  </li>
                ))}
              </ul>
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
                <dt>When</dt>
                <dd>
                  <LocalTime iso={w.startTime} />
                </dd>
                <dt>Length</dt>
                <dd>{w.duration} min</dd>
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
                {w.accessMode === 'selected' ? (
                  <>
                    <dt>Students</dt>
                    <dd>
                      {selectedIds.length
                        ? selectedIds.map((sid) => personLabel(people.get(sid ?? -1))).join(', ')
                        : 'None yet. Edit the class to pick some.'}
                    </dd>
                  </>
                ) : null}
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
            </div>
          </Panel>
        </aside>
      </div>
    </>
  )
}
