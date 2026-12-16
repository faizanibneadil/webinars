import Link from 'next/link'
import React from 'react'

import { LocalTime } from '@/components/teacher/LocalTime'
import { StatusPill } from '@/components/teacher/StatusPill'
import { DateBlock } from '@/components/ui/DateBlock'
import { IconChevronRight, IconCourse, IconRecording } from '@/components/ui/icons'
import { formatSeconds } from '@/lib/duration'
import { displayStatus, type EnrollState, isLongPast } from '@/lib/studentData'
import type { Course, Media, Webinar } from '@/payload-types'

const thumbUrl = (m: unknown): string | null =>
  m && typeof m === 'object' ? ((m as { url?: string | null }).url ?? null) : null

/** Plain-language access state for a class or course. */
export function AccessNote({ state }: { state: EnrollState | 'none' | null }) {
  if (state === null) return <span className="access-note is-open">Open to you</span>
  if (state === 'none') return <span className="access-note">Needs teacher approval</span>
  return <StatusPill status={state.status} />
}

/** Status of a class for a student list (a scheduled class whose time passed long ago was not held). */
export function ClassStatus({ webinar }: { webinar: Webinar }) {
  if (webinar.status === 'scheduled' && isLongPast(webinar))
    return <span className="status status-cancelled">Not held</span>
  return <StatusPill status={displayStatus(webinar)} />
}

/**
 * One list row: a date block (or real thumbnail) on the left, title and one meta line, and a
 * trailing badge or action. On phones the badge moves next to the meta line so the row stays
 * one compact line instead of wrapping its side column underneath.
 */
export function StudentRow({
  href,
  lead,
  title,
  meta,
  badge,
  action,
  locked = false,
}: {
  href?: string
  lead?: React.ReactNode
  title: React.ReactNode
  meta?: React.ReactNode
  /** Status badge: trailing on desktop, inline after the meta on phones */
  badge?: React.ReactNode
  /** Trailing action (btn-sm), shown on every width */
  action?: React.ReactNode
  /** Dimmed row (course class the student can't open yet) */
  locked?: boolean
}) {
  const className = `row srow${lead ? '' : ' no-lead'}${href ? ' row-link' : ''}${locked ? ' is-locked' : ''}`
  const body = (
    <>
      {lead}
      <div className="srow-body">
        <h3>{title}</h3>
        {meta || badge ? (
          <p className="meta">
            <span className="srow-meta">{meta}</span>
            {badge ? <span className="srow-badge-inline">{badge}</span> : null}
          </p>
        ) : null}
      </div>
      <div className="side">
        {badge ? <span className="srow-badge-side">{badge}</span> : null}
        {action}
        {href && !action && !badge ? <IconChevronRight className="srow-chevron" /> : null}
      </div>
    </>
  )
  return (
    <li>
      {href ? (
        <Link className={className} href={href}>
          {body}
        </Link>
      ) : (
        <div className={className}>{body}</div>
      )}
    </li>
  )
}

/** Leading tile for a class: its real thumbnail, else the date. */
export function ClassLead({
  webinar,
}: {
  webinar: Pick<Webinar, 'thumbnail' | 'startTime' | 'status'>
}) {
  const thumb = thumbUrl(webinar.thumbnail)
  if (thumb)
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="thumb" src={thumb} alt="" loading="lazy" />
  return <DateBlock iso={webinar.startTime} live={webinar.status === 'live'} />
}

/**
 * A class in a list, linking to its student page. Scheduled classes in the future need no
 * badge (the date says it); live, ended, cancelled and missed ones get one.
 */
export function StudentClassRow({
  webinar,
  showCourse = true,
  action,
  href,
  badge,
}: {
  webinar: Webinar
  showCourse?: boolean
  action?: React.ReactNode
  href?: string
  /** Replaces the status badge */
  badge?: React.ReactNode
}) {
  const course =
    showCourse && webinar.course && typeof webinar.course === 'object' ? webinar.course.title : null
  const quietStatus = webinar.status === 'scheduled' && !isLongPast(webinar)
  return (
    <StudentRow
      href={href ?? `/student/classes/${webinar.id}`}
      lead={<ClassLead webinar={webinar} />}
      title={webinar.title}
      meta={
        <>
          <LocalTime iso={webinar.startTime} /> · {webinar.duration} min
          {course ? ` · ${course}` : ''}
        </>
      }
      badge={badge ?? (quietStatus || action ? undefined : <ClassStatus webinar={webinar} />)}
      action={action}
    />
  )
}

/** A shared recording in a list. */
export function RecordingRow({ media, title }: { media: Media; title?: React.ReactNode }) {
  const w = media.webinar as Webinar
  const length = formatSeconds(media.recordingDuration)
  return (
    <StudentRow
      href={`/student/recordings/${media.id}`}
      lead={<DateBlock iso={w.startTime} />}
      title={title ?? w.title}
      meta={
        <>
          Recorded <LocalTime iso={media.createdAt} mode="date" />
          {length ? ` · ${length}` : ''}
        </>
      }
    />
  )
}

/** Card for the browse grid (class). On phones it turns into a compact list row. */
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
  const live = webinar.status === 'live'
  const course = webinar.course && typeof webinar.course === 'object' ? webinar.course.title : null
  return (
    <li>
      <Link
        className={`bcard${live ? ' is-live' : ''}${thumb ? ' has-media' : ''}`}
        href={`/student/classes/${webinar.id}`}
      >
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="bcard-media" src={thumb} alt="" loading="lazy" />
        ) : (
          <span className="bcard-lead">
            <DateBlock iso={webinar.startTime} live={live} />
          </span>
        )}
        <div className="bcard-body">
          <p className="bcard-when">
            {live ? <StatusPill status="live" /> : <LocalTime iso={webinar.startTime} />}
          </p>
          <h3>{webinar.title}</h3>
          <p className="bcard-meta">
            {teacher} · {webinar.duration} min
            {course ? ` · ${course}` : ''}
          </p>
          <div className="bcard-foot">
            <AccessNote state={state} />
          </div>
        </div>
      </Link>
    </li>
  )
}

/** Card for the browse grid (course). On phones it turns into a compact list row. */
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
      <Link className={`bcard${thumb ? ' has-media' : ''}`} href={`/student/courses/${course.id}`}>
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="bcard-media" src={thumb} alt="" loading="lazy" />
        ) : (
          <span className="bcard-lead">
            <span className="thumb">
              <IconCourse />
            </span>
          </span>
        )}
        <div className="bcard-body">
          <p className="bcard-when">
            {classes
              ? `${classes === 1 ? '1 class' : `${classes} classes`} coming up`
              : 'No classes scheduled yet'}
          </p>
          <h3>{course.title}</h3>
          <p className="bcard-meta">{teacher}</p>
          <div className="bcard-foot">
            <AccessNote state={state} />
          </div>
        </div>
      </Link>
    </li>
  )
}

/** Card for the recordings grid: a 16:9 play surface with the length, then the class. */
export function RecordingCard({ media }: { media: Media }) {
  const w = media.webinar as Webinar
  const length = formatSeconds(media.recordingDuration)
  const poster = thumbUrl(w.thumbnail)
  const course = w.course && typeof w.course === 'object' ? w.course.title : null
  return (
    <li>
      <Link className="bcard rcard has-media" href={`/student/recordings/${media.id}`}>
        <span className="rcard-media">
          {poster ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={poster} alt="" loading="lazy" />
          ) : (
            <IconRecording />
          )}
          {length ? <span className="rcard-length">{length}</span> : null}
        </span>
        <div className="bcard-body">
          <h3>{w.title}</h3>
          <p className="bcard-meta">
            Class on <LocalTime iso={w.startTime} mode="date" />
            {course ? ` · ${course}` : ''}
          </p>
        </div>
      </Link>
    </li>
  )
}

/**
 * Shared detail-page body: main column plus a 320 px aside (Details). One column on
 * narrow screens, with the aside after the main content.
 */
export function DetailLayout({ main, aside }: { main: React.ReactNode; aside: React.ReactNode }) {
  return (
    <div className="detail-grid">
      <div className="detail-main">{main}</div>
      <aside className="detail-aside">{aside}</aside>
    </div>
  )
}
