import type { RecordingState } from '@/services/liveClass/types'

/** The warning for a recording that was starting, from its next state; null when it is fine. */
export const recordingStartError = (next: RecordingState): string | null =>
  next === null || next.status === 'ERRORED'
    ? 'The recording did not start, so the class is not being recorded. Try again.'
    : null
