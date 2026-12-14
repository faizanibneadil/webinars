import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import React from 'react'

import { TeacherRequest } from '@/components/app/TeacherRequest'
import { IconCalendar, IconRecording } from '@/components/ui/icons'
import { homePathFor, requireUser } from '@/lib/session'

export const metadata: Metadata = { title: 'My classes' }
export const dynamic = 'force-dynamic'

export default async function StudentHome() {
  const user = await requireUser('/student')
  if (user.role !== 'student') redirect(homePathFor(user))

  const firstName = (user.name || user.username).split(' ')[0]

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Hi {firstName}</h1>
          <p>Your live classes and recordings will show up here.</p>
        </div>
      </div>
      <div className="stack">
        <div className="grid-2">
          <section className="panel empty">
            <IconCalendar />
            <h2 style={{ fontSize: '1.25rem' }}>No upcoming classes yet</h2>
            <p>When a teacher adds you to a class, or you enroll in one, it will appear here.</p>
          </section>
          <section className="panel empty">
            <IconRecording />
            <h2 style={{ fontSize: '1.25rem' }}>No recordings yet</h2>
            <p>Recordings your teachers share with you will be listed here.</p>
          </section>
        </div>
        <TeacherRequest userId={user.id} status={user.teacherStatus} />
      </div>
    </>
  )
}
