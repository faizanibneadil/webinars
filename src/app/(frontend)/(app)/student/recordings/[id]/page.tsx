import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'
import { LocalTime } from '@/components/LocalTime'
import { DateBlock } from '@/components/ui/DateBlock'
import { PageHeader } from '@/components/ui/PageHeader'
import { Panel } from '@/components/ui/Panel'
import { formatSeconds } from '@/utilities/formatSeconds'
import type { Webinar } from '@/payload-types'
import { findRecordings } from '@/utilities/findRecordings'
import { getPayloadClient } from '@/utilities/getPayloadClient'
import { requireStudent } from '@/utilities/requireStudent'
import { StudentRow } from '@/components/StudentRow'
import { DetailLayout } from '@/components/DetailLayout'

export const metadata: Metadata = { title: 'Watch recording' }
export const dynamic = 'force-dynamic'

export default async function WatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await requireStudent(`/student/recordings/${id}`)
  const num = Number(id)
  if (!Number.isInteger(num) || num <= 0) notFound()

  const payload = await getPayloadClient()
  const [m] = await findRecordings(payload, user, { id: num, limit: 1 })
  if (!m || !m.url) notFound()
  const w = m.webinar as Webinar
  const others = (await findRecordings(payload, user, { webinarId: w.id })).filter(
    (r) => r.id !== m.id,
  )
  const length = formatSeconds(m.recordingDuration)
  const isAudio = (m.mimeType ?? '').startsWith('audio/')
  const course = w.course && typeof w.course === 'object' ? w.course : null

  return (
    <>
      <PageHeader back={{ href: '/student/recordings', label: 'All recordings' }} title={w.title} />
      {isAudio ? (
        <audio className="player-audio" src={m.url} controls preload="metadata" />
      ) : (
        <div className="player">
          {/* Streams from /api/media/file/... which checks the student's access on every request */}
          <video src={m.url} controls preload="metadata" playsInline />
        </div>
      )}

      <DetailLayout
        main={
          <>
            {others.length ? (
              <Panel title="More from this class" flush>
                <ul className="rows">
                  {others.map((r) => {
                    const l = formatSeconds(r.recordingDuration)
                    return (
                      <StudentRow
                        key={r.id}
                        href={`/student/recordings/${r.id}`}
                        lead={<DateBlock iso={r.createdAt} />}
                        title="Class recording"
                        meta={
                          <>
                            Recorded <LocalTime iso={r.createdAt} />
                            {l ? ` · ${l}` : ''}
                          </>
                        }
                      />
                    )
                  })}
                </ul>
              </Panel>
            ) : null}
            <p className="watch-help">
              Trouble playing? Reload the page. The recording streams from the class storage, so a
              slow connection may take a moment to start.
            </p>
          </>
        }
        aside={
          <Panel title="Details">
            <dl className="facts">
              <dt>Class</dt>
              <dd>
                <Link className="link" href={`/student/classes/${w.id}`}>
                  {w.title}
                </Link>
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
              <dt>Class date</dt>
              <dd>
                <LocalTime iso={w.startTime} />
              </dd>
              {length ? (
                <>
                  <dt>Length</dt>
                  <dd>{length}</dd>
                </>
              ) : null}
            </dl>
          </Panel>
        }
      />
    </>
  )
}
