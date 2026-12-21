import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { LocalTime } from '@/components/LocalTime'
import { EmptyState } from '@/components/ui/EmptyState'
import { IconCheck } from '@/components/ui/icons'
import { PageHeader } from '@/components/ui/PageHeader'
import { Panel } from '@/components/ui/Panel'
import { StatGrid, StatTile } from '@/components/ui/StatTile'
import { findMyAttendance } from '@/utilities/findMyAttendance'
import { formatMinutes } from '@/utilities/formatMinutes'
import { getPayloadClient } from '@/utilities/getPayloadClient'
import { requireStudent } from '@/utilities/requireStudent'

export const metadata: Metadata = { title: 'My attendance' }
export const dynamic = 'force-dynamic'

export default async function AttendancePage() {
  const user = await requireStudent('/student/attendance')
  const payload = await getPayloadClient()
  const lines = await findMyAttendance(payload, user)

  const total = lines.reduce((sum, l) => sum + l.minutes, 0)
  // Calendar month on the server clock (UTC); close enough for a monthly total
  const monthStart = new Date()
  monthStart.setUTCDate(1)
  monthStart.setUTCHours(0, 0, 0, 0)
  const thisMonth = lines.filter((l) => new Date(l.firstJoin) >= monthStart)
  const monthMinutes = thisMonth.reduce((sum, l) => sum + l.minutes, 0)
  const average = lines.length ? Math.round(total / lines.length) : 0

  return (
    <>
      <PageHeader title="My attendance" />
      {lines.length ? (
        <div className="attendance">
          <StatGrid label="Attendance summary">
            <StatTile label="Classes attended" value={lines.length} />
            <StatTile label="Total time" value={formatMinutes(total)} />
            <StatTile
              label="This month"
              value={formatMinutes(monthMinutes)}
              note={thisMonth.length === 1 ? '1 class' : `${thisMonth.length} classes`}
            />
            <StatTile label="Average length" value={formatMinutes(average)} note="per class" />
          </StatGrid>

          <Panel title="Classes" flush>
            <div className="table-wrap">
              <table className="table att-table">
                <thead>
                  <tr>
                    <th scope="col">Class</th>
                    <th scope="col">Date</th>
                    <th scope="col" className="num">
                      Time in class
                    </th>
                    <th scope="col" className="num">
                      Joins
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.webinar.id}>
                      <td className="att-class">
                        <Link className="link" href={`/student/classes/${l.webinar.id}`}>
                          {l.webinar.title}
                        </Link>
                      </td>
                      <td className="att-date">
                        <LocalTime iso={l.webinar.startTime ?? l.firstJoin} mode="date" />
                      </td>
                      <td className="num att-time">
                        {formatMinutes(l.minutes)}
                        {l.inClass ? ', in class now' : ''}
                      </td>
                      <td className="num att-joins">
                        {l.joins}
                        <span className="att-joins-label">
                          {l.joins === 1 ? ' join' : ' joins'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      ) : (
        <EmptyState icon={<IconCheck />} title="Nothing recorded yet">
          When you join a class that tracks attendance, your time in class shows up here.
        </EmptyState>
      )}
    </>
  )
}
