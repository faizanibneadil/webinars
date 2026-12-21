import type { Webinar } from '@/payload-types'
import { isLongPast } from '@/utilities/isLongPast'
import { StatusPill } from '@/components/StatusPill'
import { displayStatus } from '@/utilities/displayStatus'

/** Status of a class for a student list (a scheduled class whose time passed long ago was not held). */
export function ClassStatus({ webinar }: { webinar: Webinar }) {
  if (webinar.status === 'scheduled' && isLongPast(webinar))
    return <span className="status status-cancelled">Not held</span>
  return <StatusPill status={displayStatus(webinar)} />
}
