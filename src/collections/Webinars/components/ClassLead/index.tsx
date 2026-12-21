import type { Webinar } from '@/payload-types'
import { thumbUrl } from '@/utilities/thumbUrl'
import { DateBlock } from '@/components/ui/DateBlock'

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
