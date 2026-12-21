import { LocalTime } from '@/components/LocalTime'

/** "Joined 3 Dec 2026" style date in a table cell. */
export const DateCell = ({ iso }: { iso?: string | null }) => (
  <LocalTime iso={iso} mode="date" fallback="Not set" />
)
