import type { Metadata } from 'next'
import React from 'react'

import { GateView } from '@/components/GateView'
import { PageHeader } from '@/components/ui/PageHeader'
import { WebinarForm } from '@/collections/Webinars/components/WebinarForm'
import { requireTeacher } from '@/utilities/requireTeacher'
import { getMyCourses } from '@/utilities/getMyCourses'
import { defaultStart } from '@/collections/Webinars/utilities/defaultStart'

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
    <>
      <PageHeader
        back={{ href: course ? `/teacher/courses/${course}` : '/teacher/classes', label: 'Back' }}
        title="New class"
        subtitle="Students only see it after you schedule it."
      />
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
    </>
  )
}
