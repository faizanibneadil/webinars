import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { LocalTime } from '@/components/teacher/LocalTime'
import { getPayloadClient, requireStudent } from '@/lib/student'
import { findRecordings, formatMinutes } from '@/lib/studentData'
import type { Webinar } from '@/payload-types'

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
  const length = m.recordingDuration
    ? formatMinutes(Math.max(1, Math.round(m.recordingDuration / 60)))
    : null
  const isAudio = (m.mimeType ?? '').startsWith('audio/')

  return (
    <>
      <Link className="back-link" href="/student/recordings">
        ← All recordings
      </Link>
      <div className="page-head">
        <div>
          <h1>{w.title}</h1>
          <p>
            Class on <LocalTime iso={w.startTime} />
            {length ? ` · ${length}` : ''}
          </p>
        </div>
      </div>
      <div className="stack" style={{ gap: '2rem' }}>
        {isAudio ? (
          <audio className="player-audio" src={m.url} controls preload="metadata" />
        ) : (
          <div className="player">
            {/* Streams from /api/media/file/... which checks the student's access on every request */}
            <video src={m.url} controls preload="metadata" playsInline />
          </div>
        )}
        <p className="muted small">
          Trouble playing? Reload the page. The recording streams straight from the class storage,
          so a slow connection may take a moment to start.{' '}
          <Link className="link" href={`/student/classes/${w.id}`}>
            Go to the class page
          </Link>
        </p>
        {others.length ? (
          <section>
            <div className="section-title">
              <h2>More from this class</h2>
            </div>
            <ul className="rows">
              {others.map((r) => (
                <li key={r.id}>
                  <Link className="row row-link no-thumb" href={`/student/recordings/${r.id}`}>
                    <div>
                      <h3>
                        Recording from <LocalTime iso={r.createdAt} mode="datetime" />
                      </h3>
                    </div>
                    <span className="link small">Watch</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </>
  )
}
