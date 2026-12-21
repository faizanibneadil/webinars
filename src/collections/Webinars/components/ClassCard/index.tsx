import Link from 'next/link'

import type { Webinar } from '@/payload-types'
import type { EnrollState } from '@/utilities/getMyEnrollments'
import { thumbUrl } from '@/utilities/thumbUrl'
import { DateBlock } from '@/components/ui/DateBlock'
import { StatusPill } from '@/components/StatusPill'
import { LocalTime } from '@/components/LocalTime'
import { AccessNote } from '@/collections/Enrollments/components/AccessNote'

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
          <h2>{webinar.title}</h2>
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
