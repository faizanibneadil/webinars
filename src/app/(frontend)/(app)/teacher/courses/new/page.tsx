import type { Metadata } from 'next'
import React from 'react'

import { CourseForm } from '@/collections/Courses/components/CourseForm'
import { GateView } from '@/components/GateView'
import { PageHeader } from '@/components/ui/PageHeader'
import { requireTeacher } from '@/utilities/requireTeacher'

export const metadata: Metadata = { title: 'New course' }
export const dynamic = 'force-dynamic'

export default async function NewCoursePage() {
  const gate = await requireTeacher('/teacher/courses/new')
  if (!gate.ok) return <GateView gate={gate} />
  return (
    <>
      <PageHeader
        back={{ href: '/teacher/courses', label: 'All courses' }}
        title="New course"
        subtitle="Add classes to it once it is created."
      />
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
    </>
  )
}
