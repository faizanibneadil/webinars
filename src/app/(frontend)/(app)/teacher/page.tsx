import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import React from 'react'

import { IconCourse, IconLive } from '@/components/ui/icons'
import { homePathFor, requireUser } from '@/lib/session'

export const metadata: Metadata = { title: 'Teacher dashboard' }
export const dynamic = 'force-dynamic'

export default async function TeacherHome() {
  const user = await requireUser('/teacher')
  if (user.role !== 'teacher' && user.role !== 'admin') redirect(homePathFor(user))

  const firstName = (user.name || user.username).split(' ')[0]

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Welcome, {firstName}</h1>
          <p>Plan courses and classes, then go live with your students.</p>
        </div>
      </div>
      <div className="grid-2">
        <section className="panel empty">
          <IconCourse />
          <h2 style={{ fontSize: '1.25rem' }}>Your courses</h2>
          <p>Course and class management is coming next. Your courses will be listed here.</p>
        </section>
        <section className="panel empty">
          <IconLive />
          <h2 style={{ fontSize: '1.25rem' }}>Upcoming live classes</h2>
          <p>Scheduled classes will appear here with a button to start them.</p>
        </section>
      </div>
    </>
  )
}
