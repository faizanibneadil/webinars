import React from 'react'

import type { Media, Webinar } from '@/payload-types'
import { formatSeconds } from '@/utilities/formatSeconds'
import { StudentRow } from '@/components/StudentRow'
import { DateBlock } from '@/components/ui/DateBlock'
import { LocalTime } from '@/components/LocalTime'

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
