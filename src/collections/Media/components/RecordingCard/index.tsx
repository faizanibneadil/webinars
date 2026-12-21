import Link from 'next/link'

import type { Media, Webinar } from '@/payload-types'
import { formatSeconds } from '@/utilities/formatSeconds'
import { thumbUrl } from '@/utilities/thumbUrl'
import { IconRecording } from '@/components/ui/icons'
import { LocalTime } from '@/components/LocalTime'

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
          <h2>{w.title}</h2>
          <p className="bcard-meta">
            Class on <LocalTime iso={w.startTime} mode="date" />
            {course ? ` · ${course}` : ''}
          </p>
        </div>
      </Link>
    </li>
  )
}
