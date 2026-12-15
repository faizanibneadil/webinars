import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { CourseForm } from '@/components/teacher/CourseForm'
import { GateView } from '@/components/teacher/GateView'
import { requireTeacher } from '@/lib/teacher'

export const metadata: Metadata = { title: 'New course' }
export const dynamic = 'force-dynamic'

export default async function NewCoursePage() {
  const gate = await requireTeacher('/teacher/courses/new')
  if (!gate.ok) return <GateView gate={gate} />
  return (
    <div style={{ maxWidth: 760 }}>
      <Link className="back-link" href="/teacher/courses">
        ← Back
      </Link>
      <div className="page-head">
        <div>
          <h1>New course</h1>
          <p>Add classes to it once it is created.</p>
        </div>
      </div>
      <CourseForm
        teacherId={gate.user.id}
        initial={{
          title: '',
          description: '',
          thumbnail: null,
          accessMode: 'all',
          selectedStudents: [],
          coHosts: [],
        }}
      />
    </div>
  )
}
