import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { LocalTime } from '@/components/teacher/LocalTime'
import { IconRecording } from '@/components/ui/icons'
import { getPayloadClient, requireStudent } from '@/lib/student'
import { findRecordings, formatMinutes } from '@/lib/studentData'
import type { Webinar } from '@/payload-types'

export const metadata: Metadata = { title: 'Recordings' }
export const dynamic = 'force-dynamic'

export default async function RecordingsPage() {
  const user = await requireStudent('/student/recordings')
  const payload = await getPayloadClient()
  const recordings = await findRecordings(payload, user)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Recordings</h1>
          <p>
            Class recordings your teachers shared with you. Only you and your class can watch them.
          </p>
        </div>
      </div>
      {recordings.length ? (
        <ul className="rows">
          {recordings.map((m) => {
            const w = m.webinar as Webinar
            const length = m.recordingDuration
              ? formatMinutes(Math.max(1, Math.round(m.recordingDuration / 60)))
              : null
            return (
              <li key={m.id}>
                <Link className="row row-link" href={`/student/recordings/${m.id}`}>
                  <span className="thumb">
                    <IconRecording />
                  </span>
                  <div>
                    <h3>{w.title}</h3>
                    <p className="meta">
                      Class on <LocalTime iso={w.startTime} mode="date" />
                      {length ? ` · ${length}` : ''}
                    </p>
                  </div>
                  <span className="link small">Watch</span>
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <section className="panel empty">
          <IconRecording />
          <h2 style={{ fontSize: '1.25rem' }}>No recordings yet</h2>
          <p>After a class, your teacher can share its recording. It will show up here.</p>
        </section>
      )}
    </>
  )
}
