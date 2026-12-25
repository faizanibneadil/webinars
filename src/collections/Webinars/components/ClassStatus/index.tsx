import type { Webinar } from '@/payload-types'
import { isLongPast } from '@/utilities/isLongPast'
import { StatusPill } from '@/components/StatusPill'
import { displayStatus } from '@/utilities/displayStatus'

/** Status of a class (a scheduled class whose time passed long ago was not held). */
export function ClassStatus({ webinar, className }: { webinar: Webinar; className?: string }) {
  if (webinar.status === 'scheduled' && isLongPast(webinar))
    return (
      <span className={`status status-cancelled${className ? ` ${className}` : ''}`}>Not held</span>
    )
  return <StatusPill status={displayStatus(webinar)} className={className} />
}
