import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { GateView } from '@/components/teacher/GateView'
import { WebinarForm } from '@/components/teacher/WebinarForm'
import { getMyCourses, requireTeacher } from '@/lib/teacher'
import { defaultStart } from '@/lib/teacherForms'

export const metadata: Metadata = { title: 'New class' }
export const dynamic = 'force-dynamic'

export default async function NewClassPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string }>
}) {
  const gate = await requireTeacher('/teacher/classes/new')
  if (!gate.ok) return <GateView gate={gate} />
  const courses = await getMyCourses(gate.user)
  const wanted = Number((await searchParams).course)
  const course = courses.find((c) => c.id === wanted)?.id ?? null

  return (
    <div style={{ maxWidth: 760 }}>
      <Link className="back-link" href={course ? `/teacher/courses/${course}` : '/teacher/classes'}>
        ← Back
      </Link>
      <div className="page-head">
        <div>
          <h1>New class</h1>
          <p>Students only see it after you schedule it.</p>
        </div>
      </div>
      <WebinarForm
        hostId={gate.user.id}
        courses={courses.map((c) => ({ id: c.id, title: c.title }))}
        initial={{
          title: '',
          description: '',
          topic: '',
          thumbnail: null,
          startTime: defaultStart(),
          duration: 60,
          course,
          accessMode: course ? 'course' : 'all',
          selectedStudents: [],
          coHosts: [],
          features: { whiteboard: true, chat: true, autoRecording: false, attendance: false },
          status: 'draft',
        }}
      />
    </div>
  )
}
