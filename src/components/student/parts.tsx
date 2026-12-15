import Link from 'next/link'
import React from 'react'

import { LocalTime } from '@/components/teacher/LocalTime'
import { StatusPill } from '@/components/teacher/StatusPill'
import { IconCourse, IconLive } from '@/components/ui/icons'
import { displayStatus, type EnrollState, isLongPast } from '@/lib/studentData'
import type { Course, Webinar } from '@/payload-types'

const thumbUrl = (m: unknown): string | null =>
  m && typeof m === 'object' ? ((m as { url?: string | null }).url ?? null) : null

/** Plain-language access state for a class or course card. */
export function AccessNote({ state }: { state: EnrollState | 'none' | null }) {
  if (state === null) return <span className="access-note">Open to you</span>
  if (state === 'none') return <span className="access-note">Needs teacher approval</span>
  return <StatusPill status={state.status} />
}

/** A class in a list, linking to its student page. */
export function StudentClassRow({
  webinar,
  showCourse = true,
  side,
  href,
}: {
  webinar: Webinar
  showCourse?: boolean
  side?: React.ReactNode
  href?: string
}) {
  const thumb = thumbUrl(webinar.thumbnail)
  const course =
    showCourse && webinar.course && typeof webinar.course === 'object' ? webinar.course.title : null
  return (
    <li>
      <Link className="row row-link" href={href ?? `/student/classes/${webinar.id}`}>
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="thumb" src={thumb} alt="" />
        ) : (
          <span className="thumb">
            <IconLive />
          </span>
        )}
        <div>
          <h3>{webinar.title}</h3>
          <p className="meta">
            <LocalTime iso={webinar.startTime} /> · {webinar.duration} min
            {course ? ` · ${course}` : ''}
          </p>
        </div>
        <div className="side">
          {side ??
            (webinar.status === 'scheduled' && isLongPast(webinar) ? (
              // Its time passed and the teacher never started it
              <span className="status status-cancelled">Not held</span>
            ) : (
              <StatusPill status={displayStatus(webinar)} />
            ))}
        </div>
      </Link>
    </li>
  )
}

/** Card for the browse grid (class). */
export function ClassCard({
  webinar,
  teacher,
  state,
}: {
  webinar: Webinar
  teacher: string
  state: EnrollState | 'none' | null
}) {
  const thumb = thumbUrl(webinar.thumbnail)
  const course = webinar.course && typeof webinar.course === 'object' ? webinar.course.title : null
  return (
    <li>
      <Link className="card" href={`/student/classes/${webinar.id}`}>
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="card-media" src={thumb} alt="" />
        ) : (
          <span className="card-media placeholder">
            <IconLive />
          </span>
        )}
        <div className="card-body">
          <p className="when">
            {webinar.status === 'live' ? (
              <StatusPill status="live" />
            ) : (
              <LocalTime iso={webinar.startTime} />
            )}
          </p>
          <h3>{webinar.title}</h3>
          <p className="meta">
            {teacher} · {webinar.duration} min
            {course ? ` · ${course}` : ''}
          </p>
          <div className="card-foot">
            <AccessNote state={state} />
          </div>
        </div>
      </Link>
    </li>
  )
}

/** Card for the browse grid (course). */
export function CourseCard({
  course,
  teacher,
  classes,
  state,
}: {
  course: Course
  teacher: string
  classes: number
  state: EnrollState | 'none' | null
}) {
  const thumb = thumbUrl(course.thumbnail)
  return (
    <li>
      <Link className="card" href={`/student/courses/${course.id}`}>
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="card-media" src={thumb} alt="" />
        ) : (
          <span className="card-media placeholder">
            <IconCourse />
          </span>
        )}
        <div className="card-body">
          <h3>{course.title}</h3>
          <p className="meta">
            {teacher}
            {classes ? ` · ${classes === 1 ? '1 class' : `${classes} classes`} coming up` : ''}
          </p>
          <div className="card-foot">
            <AccessNote state={state} />
          </div>
        </div>
      </Link>
    </li>
  )
}
