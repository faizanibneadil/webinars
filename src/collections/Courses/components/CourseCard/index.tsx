import Link from 'next/link'

import type { Course } from '@/payload-types'
import type { EnrollState } from '@/utilities/getMyEnrollments'
import { thumbUrl } from '@/utilities/thumbUrl'
import { IconCourse } from '@/components/ui/icons'
import { AccessNote } from '@/collections/Enrollments/components/AccessNote'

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
          <h2>{course.title}</h2>
          <p className="bcard-meta">{teacher}</p>
          <div className="bcard-foot">
            <AccessNote state={state} />
          </div>
        </div>
      </Link>
    </li>
  )
}
