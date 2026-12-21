import Link from 'next/link'
import React from 'react'

import { DateBlock } from '@/components/ui/DateBlock'
import type { Webinar } from '@/payload-types'

import { LocalTime } from '@/components/LocalTime'
import { StatusPill } from '@/components/StatusPill'
import { displayStatus } from '@/utilities/displayStatus'
import { mediaUrl } from '@/utilities/mediaUrl'

/** One class in a list (links to its page). */
export function ClassRow({
  webinar,
  showCourse = true,
  host,
}: {
  webinar: Webinar
  showCourse?: boolean
  /** Host name, shown in the admin area where classes of many teachers are listed. */
  host?: string
}) {
  const thumb = mediaUrl(webinar.thumbnail)
  const status = displayStatus(webinar)
  const course =
    showCourse && webinar.course && typeof webinar.course === 'object' ? webinar.course.title : null
  return (
    <li>
      <Link className="row row-link class-row" href={`/teacher/classes/${webinar.id}`}>
        {thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="thumb" src={thumb} alt="" />
        ) : (
          <DateBlock iso={webinar.startTime} live={status === 'live'} />
        )}
        <div>
          <h3>{webinar.title}</h3>
          <p className="meta">
            {/* Phones: the badge sits inline before the meta instead of on its own line */}
            <StatusPill status={status} className="meta-status" />
            <LocalTime iso={webinar.startTime} /> · {webinar.duration} min
            {course ? ` · ${course}` : ''}
            {host ? ` · ${host}` : ''}
          </p>
        </div>
        <div className="side">
          <StatusPill status={status} />
        </div>
      </Link>
    </li>
  )
}
