import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { GateView } from '@/components/GateView'
import { EmptyState } from '@/components/ui/EmptyState'
import { IconChevronRight, IconCourse } from '@/components/ui/icons'
import { PageHeader } from '@/components/ui/PageHeader'
import { requireTeacher } from '@/utilities/requireTeacher'
import { getMyCourses } from '@/utilities/getMyCourses'
import { getMyWebinars } from '@/utilities/getMyWebinars'
import { mediaUrl } from '@/utilities/mediaUrl'

export const metadata: Metadata = { title: 'Courses' }
export const dynamic = 'force-dynamic'

const accessText: Record<string, string> = {
  all: 'Open to all students',
  selected: 'Picked students only',
  enrollment: 'Students you approve',
}

export default async function CoursesPage() {
  const gate = await requireTeacher('/teacher/courses')
  if (!gate.ok) return <GateView gate={gate} />
  const courses = await getMyCourses(gate.user)
  const classes = courses.length
    ? await getMyWebinars(gate.user, {
        courseIds: courses.map((c) => c.id),
        extra: { course: { in: courses.map((c) => c.id) } },
      })
    : []
  const count = new Map<number, number>()
  for (const w of classes) {
    const cid = typeof w.course === 'object' && w.course ? w.course.id : Number(w.course)
    count.set(cid, (count.get(cid) ?? 0) + 1)
  }

  return (
    <>
      <PageHeader
        title="Courses"
        subtitle="A course groups many classes with one set of students."
        actions={
          <Link className="btn btn-primary" href="/teacher/courses/new">
            New course
          </Link>
        }
      />
      {courses.length ? (
        <ul className="rows">
          {courses.map((c) => {
            const thumb = mediaUrl(c.thumbnail)
            const n = count.get(c.id) ?? 0
            return (
              <li key={c.id}>
                <Link className="row row-link" href={`/teacher/courses/${c.id}`}>
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img className="thumb" src={thumb} alt="" />
                  ) : (
                    <span className="thumb">
                      <IconCourse />
                    </span>
                  )}
                  <div>
                    <h3>{c.title}</h3>
                    <p className="meta">
                      {n} {n === 1 ? 'class' : 'classes'} · {accessText[c.accessMode]}
                    </p>
                  </div>
                  <IconChevronRight className="row-chevron" />
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <EmptyState icon={<IconCourse />} title="No courses yet">
          Create a course when you teach a series of classes to the same group of students. Use
          &ldquo;New course&rdquo; above to start.
        </EmptyState>
      )}
    </>
  )
}
