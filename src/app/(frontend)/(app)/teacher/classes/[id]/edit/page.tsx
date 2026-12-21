import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import React from 'react'

import { GateView } from '@/components/GateView'
import { PageHeader } from '@/components/ui/PageHeader'
import { WebinarForm } from '@/collections/Webinars/components/WebinarForm'
import { requireTeacher } from '@/utilities/requireTeacher'
import { parseRelId } from '@/utilities/parseRelId'
import { getMyCourses } from '@/utilities/getMyCourses'
import { getMyWebinars } from '@/utilities/getMyWebinars'
import { webinarToForm } from '@/collections/Webinars/utilities/webinarToForm'

export const metadata: Metadata = { title: 'Edit class' }
export const dynamic = 'force-dynamic'

export default async function EditClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const gate = await requireTeacher(`/teacher/classes/${id}/edit`)
  if (!gate.ok) return <GateView gate={gate} />
  const num = Number(id)
  if (!Number.isInteger(num) || num <= 0) notFound()

  const [courses, [webinar]] = await Promise.all([
    getMyCourses(gate.user),
    getMyWebinars(gate.user, {
      extra: { id: { equals: num } },
      limit: 1,
    }),
  ])
  if (!webinar) notFound()

  // Keep the current course in the list even if this teacher only co-hosts the class
  const options = courses.map((c) => ({ id: c.id, title: c.title }))
  const current = webinar.course
  if (current && typeof current === 'object' && !options.some((o) => o.id === current.id)) {
    options.unshift({ id: current.id, title: current.title })
  }

  return (
    <>
      <PageHeader
        back={{ href: `/teacher/classes/${webinar.id}`, label: 'Back to class' }}
        title="Edit class"
      />
      <WebinarForm
        hostId={parseRelId(webinar.host)}
        courses={options}
        initial={await webinarToForm(webinar)}
      />
    </>
  )
}
