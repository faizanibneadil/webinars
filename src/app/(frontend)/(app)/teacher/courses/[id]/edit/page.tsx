import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { CourseForm } from '@/components/teacher/CourseForm'
import { GateView } from '@/components/teacher/GateView'
import { getMyCourses, relId, requireTeacher } from '@/lib/teacher'
import { courseToForm } from '@/lib/teacherForms'

export const metadata: Metadata = { title: 'Edit course' }
export const dynamic = 'force-dynamic'

export default async function EditCoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const gate = await requireTeacher(`/teacher/courses/${id}/edit`)
  if (!gate.ok) return <GateView gate={gate} />
  const course = (await getMyCourses(gate.user)).find((c) => c.id === Number(id))
  if (!course) notFound()
  return (
    <div style={{ maxWidth: 760 }}>
      <Link className="back-link" href={`/teacher/courses/${course.id}`}>
        ← Back to course
      </Link>
      <div className="page-head">
        <div>
          <h1>Edit course</h1>
        </div>
      </div>
      <CourseForm teacherId={relId(course.teacher)} initial={await courseToForm(course)} />
    </div>
  )
}
