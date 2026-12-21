import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import React from 'react'

import { CourseForm } from '@/collections/Courses/components/CourseForm'
import { GateView } from '@/components/GateView'
import { PageHeader } from '@/components/ui/PageHeader'
import { checkIsAdmin } from '@/access/utilities'
import { requireTeacher } from '@/utilities/requireTeacher'
import { parseRelId } from '@/utilities/parseRelId'
import { getMyCourses } from '@/utilities/getMyCourses'
import { courseToForm } from '@/collections/Courses/utilities/courseToForm'

export const metadata: Metadata = { title: 'Edit course' }
export const dynamic = 'force-dynamic'

export default async function EditCoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const gate = await requireTeacher(`/teacher/courses/${id}/edit`)
  if (!gate.ok) return <GateView gate={gate} />
  const course = (await getMyCourses(gate.user)).find((c) => c.id === Number(id))
  if (!course) notFound()
  return (
    <>
      <PageHeader
        back={{ href: `/teacher/courses/${course.id}`, label: 'Back to course' }}
        title="Edit course"
      />
      <CourseForm
        teacherId={parseRelId(course.teacher)}
        initial={await courseToForm(course)}
        canDelete={checkIsAdmin(gate.user) || parseRelId(course.teacher) === gate.user.id}
      />
    </>
  )
}
