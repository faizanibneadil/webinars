import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { GateView } from '@/components/teacher/GateView'
import { WebinarForm } from '@/components/teacher/WebinarForm'
import { getMyCourses, getMyWebinars, relId, requireTeacher } from '@/lib/teacher'
import { webinarToForm } from '@/lib/teacherForms'

export const metadata: Metadata = { title: 'Edit class' }
export const dynamic = 'force-dynamic'

export default async function EditClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const gate = await requireTeacher(`/teacher/classes/${id}/edit`)
  if (!gate.ok) return <GateView gate={gate} />
  const num = Number(id)
  if (!Number.isInteger(num) || num <= 0) notFound()

  const courses = await getMyCourses(gate.user)
  const [webinar] = await getMyWebinars(gate.user, {
    courseIds: courses.map((c) => c.id),
    extra: { id: { equals: num } },
    limit: 1,
  })
  if (!webinar) notFound()

  // Keep the current course in the list even if this teacher only co-hosts the class
  const options = courses.map((c) => ({ id: c.id, title: c.title }))
  const current = webinar.course
  if (current && typeof current === 'object' && !options.some((o) => o.id === current.id)) {
    options.unshift({ id: current.id, title: current.title })
  }

  return (
    <div style={{ maxWidth: 760 }}>
      <Link className="back-link" href={`/teacher/classes/${webinar.id}`}>
        ← Back to class
      </Link>
      <div className="page-head">
        <div>
          <h1>Edit class</h1>
        </div>
      </div>
      <WebinarForm
        hostId={relId(webinar.host)}
        courses={options}
        initial={await webinarToForm(webinar)}
      />
    </div>
  )
}
