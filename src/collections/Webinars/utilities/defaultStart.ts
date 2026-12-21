/** A sensible first start time: next full hour, at least 30 minutes from now. */
export const defaultStart = () => {
  const d = new Date(Date.now() + 30 * 60_000)
  d.setMinutes(0, 0, 0)
  d.setHours(d.getHours() + 1)
  return d.toISOString()
}
