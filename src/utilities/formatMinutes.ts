/** "1 h 5 min" / "12 min" */
export const formatMinutes = (m: number) => {
  const h = Math.floor(m / 60)
  const rest = m % 60
  if (!h) return `${rest} min`
  return rest ? `${h} h ${rest} min` : `${h} h`
}
