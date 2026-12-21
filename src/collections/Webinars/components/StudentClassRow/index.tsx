import React from 'react'

import type { Webinar } from '@/payload-types'
import { isLongPast } from '@/utilities/isLongPast'
import { StudentRow } from '@/components/StudentRow'
import { ClassLead } from '@/collections/Webinars/components/ClassLead'
import { LocalTime } from '@/components/LocalTime'
import { ClassStatus } from '@/collections/Webinars/components/ClassStatus'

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
