import type { EnrollState } from '@/utilities/getMyEnrollments'
import { StatusPill } from '@/components/StatusPill'

/** Plain-language access state for a class or course. */
export function AccessNote({ state }: { state: EnrollState | 'none' | null }) {
  if (state === null) return <span className="access-note is-open">Open to you</span>
  if (state === 'none') return <span className="access-note">Needs teacher approval</span>
  return <StatusPill status={state.status} />
}
