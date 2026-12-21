import { isPresenterPreset } from '../types'
import type { Meeting } from '../useMeeting'

/**
 * True when a student (not a teacher) opened the board, e.g. from the browser console: the
 * board then stays closed here and the lead teacher closes it for everyone (Room).
 */
export const openedByStudent = (meeting: Meeting, enabledBy: string) => {
  if (!enabledBy) return false
  if (enabledBy === meeting.self.id) return !isPresenterPreset(meeting.self.presetName)
  try {
    const p = meeting.participants.joined.get(enabledBy)
    return Boolean(p) && !isPresenterPreset(p!.presetName)
  } catch {
    return false
  }
}
