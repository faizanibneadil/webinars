import Link from 'next/link'
import React from 'react'

import { LocalTime } from '@/components/teacher/LocalTime'
import { hasStarted } from '@/lib/studentData'
import type { Webinar } from '@/payload-types'

/**
 * The class on the chalkboard: when it is, and the one thing to do next.
 * Join opens only while the teacher has the class live.
 */
export function JoinPanel({
  webinar: w,
  canJoin,
  teacher,
  showDetailsLink = false,
  asTitle = false,
  children,
}: {
  webinar: Webinar
  canJoin: boolean
  teacher: string
  /** Overview: link to the class page while it is not live yet */
  showDetailsLink?: boolean
  /** Class page: the panel is the page title (h1) */
  asTitle?: boolean
  /** Shown instead of the join action when the student has no access (enroll button) */
  children?: React.ReactNode
}) {
  const started = hasStarted(w)
  const course = w.course && typeof w.course === 'object' ? w.course.title : null

  let when: React.ReactNode
  if (w.status === 'live') when = 'Live now'
  else if (w.status === 'ended') when = 'This class has ended'
  else if (w.status === 'cancelled') when = 'This class was cancelled'
  else if (started) when = 'Starting soon, waiting for the teacher'
  else
    when = (
      <>
        Starts <LocalTime iso={w.startTime} />
      </>
    )

  let action: React.ReactNode = null
  if (!canJoin) action = children ?? null
  else if (w.status === 'live')
    action = (
      <Link className="btn btn-primary" href={`/live/${w.id}`}>
        Join class
      </Link>
    )
  else if (w.status === 'scheduled')
    action = showDetailsLink ? (
      <Link className="btn btn-primary" href={`/student/classes/${w.id}`}>
        Class details
      </Link>
    ) : (
      <div className="join-wait">
        <button type="button" className="btn btn-primary" disabled>
          Join class
        </button>
        <span>Opens when your teacher starts the class</span>
      </div>
    )

  return (
    <section className={`next-class on-board${w.status === 'live' ? ' is-live' : ''}`}>
      <div>
        <p className="when">{when}</p>
        {asTitle ? (
          <h1 className="next-title">{w.title}</h1>
        ) : (
          <h2 className="next-title">{w.title}</h2>
        )}
        <p>
          {teacher} · {w.duration} min{course ? ` · ${course}` : ''}
        </p>
      </div>
      {action ? <div className="next-action">{action}</div> : null}
    </section>
  )
}
