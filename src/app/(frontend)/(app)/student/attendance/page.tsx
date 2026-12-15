import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { LocalTime } from '@/components/teacher/LocalTime'
import { IconCheck } from '@/components/ui/icons'
import { getPayloadClient, requireStudent } from '@/lib/student'
import { findMyAttendance, formatMinutes } from '@/lib/studentData'

export const metadata: Metadata = { title: 'My attendance' }
export const dynamic = 'force-dynamic'

export default async function AttendancePage() {
  const user = await requireStudent('/student/attendance')
  const payload = await getPayloadClient()
  const lines = await findMyAttendance(payload, user)
  const total = lines.reduce((sum, l) => sum + l.minutes, 0)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>My attendance</h1>
          <p>
            {lines.length
              ? `${lines.length === 1 ? '1 class' : `${lines.length} classes`}, ${formatMinutes(total)} in class in total.`
              : 'Time you spent in classes that track attendance.'}
          </p>
        </div>
      </div>
      {lines.length ? (
        <div className="panel table-wrap" style={{ padding: 0 }}>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Class</th>
                <th scope="col">Date</th>
                <th scope="col">Time in class</th>
                <th scope="col">Joins</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.webinar.id}>
                  <td>
                    <Link className="link" href={`/student/classes/${l.webinar.id}`}>
                      {l.webinar.title}
                    </Link>
                  </td>
                  <td>
                    <LocalTime iso={l.firstJoin} mode="date" />
                  </td>
                  <td>
                    {formatMinutes(l.minutes)}
                    {l.inClass ? ', in class now' : ''}
                  </td>
                  <td>{l.joins}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <section className="panel empty">
          <IconCheck />
          <h2 style={{ fontSize: '1.25rem' }}>Nothing recorded yet</h2>
          <p>When you join a class that tracks attendance, your time in class shows up here.</p>
        </section>
      )}
    </>
  )
}
