/**
 * Length of a recording: "45 sec", "12 min", "1 h 5 min". Under a minute shows seconds
 * (a short clip is not "1 min"); longer ones round to the nearest minute.
 */
export const formatSeconds = (seconds?: number | null): string | null => {
  if (!seconds || seconds <= 0) return null
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} sec`
  const total = Math.round(seconds / 60)
  const h = Math.floor(total / 60)
  const m = total % 60
  if (!h) return `${m} min`
  return m ? `${h} h ${m} min` : `${h} h`
}
