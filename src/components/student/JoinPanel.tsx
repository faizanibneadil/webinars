import Link from 'next/link'
import React from 'react'

import { LocalTime } from '@/components/teacher/LocalTime'
import { StatusPill } from '@/components/teacher/StatusPill'
import { hasStarted } from '@/lib/studentData'
import type { Webinar } from '@/payload-types'

/** Starts within this many minutes (or already due): Join is shown, waiting for the teacher. */
export const SOON_MINUTES = 15

export const startsSoon = (w: Pick<Webinar, 'status' | 'startTime'>, minutes = SOON_MINUTES) =>
  w.status === 'scheduled' && new Date(w.startTime).getTime() - Date.now() < minutes * 60_000

/**
 * The class on the chalkboard (one per page). Join opens only while the teacher has the
 * class live; until then it is a disabled button with a short note.
 *
 * - `overview`: the student home. Title is the class; a class that is not close yet links
 *   to its page instead of showing a Join button.
 * - `detail`: the class or course page, shown only when the class is live or about to start.
 */
export function JoinPanel({
  webinar: w,
  teacher,
  variant = 'overview',
}: {
  webinar: Webinar
  teacher: string
  variant?: 'overview' | 'detail'
}) {
  const live = w.status === 'live'
  const course = w.course && typeof w.course === 'object' ? w.course.title : null
  const close = live || startsSoon(w)

  let action: React.ReactNode
  if (live)
    action = (
      <Link className="btn btn-primary" href={`/live/${w.id}`}>
        Join class
      </Link>
    )
  else if (close || variant === 'detail')
    action = (
      <div className="join-wait">
        <button type="button" className="btn btn-primary" disabled>
          Join class
        </button>
        <span>Opens when your teacher starts the class</span>
      </div>
    )
  else
    action = (
      <Link className="btn btn-secondary" href={`/student/classes/${w.id}`}>
        Class details
      </Link>
    )

  let title: React.ReactNode = w.title
  let meta: React.ReactNode = (
    <>
      {live ? (
        <StatusPill status="live" />
      ) : (
        <span>
          {hasStarted(w) ? 'Starting soon' : 'Starts'}{' '}
          {hasStarted(w) ? null : <LocalTime iso={w.startTime} />}
        </span>
      )}
      <span>
        {teacher} · {w.duration} min{course ? ` · ${course}` : ''}
      </span>
    </>
  )
  if (variant === 'detail') {
    title = live ? 'Your class is live' : hasStarted(w) ? 'Starting any moment' : 'Starting soon'
    meta = live ? (
      <span>{teacher} has started the class. Join to see the board and the chat.</span>
    ) : (
      <span>
        {hasStarted(w) ? (
          'Waiting for your teacher to start.'
        ) : (
          <>
            Starts <LocalTime iso={w.startTime} mode="time" />.
          </>
        )}{' '}
        This page updates by itself.
      </span>
    )
  }

  return (
    <section className={`next-class on-board student-hero${live ? ' is-live' : ''}`}>
      <div>
        <h2 className="next-title">{title}</h2>
        <p className="next-meta">{meta}</p>
      </div>
      <div className="next-action">{action}</div>
    </section>
  )
}
