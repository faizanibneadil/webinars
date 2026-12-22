import type { Meeting } from '../useMeeting'
import type { ToastFn } from './Toasts'

/** The cloud recorder needs some seconds to open its page and join the class. */
const START_WITHIN_MS = 90_000

/**
 * After Record was pressed: tells the teacher when the recording never begins. The room hears
 * from a recording only once it films, so one that failed to start is otherwise silent.
 */
export function warnIfNotRecording(meeting: Meeting, toast: ToastFn): void {
  const { recording } = meeting
  if (recording.recordingState === 'RECORDING') return
  const settle = () => {
    clearTimeout(timer)
    recording.off('recordingUpdate', settle)
  }
  const timer = setTimeout(() => {
    settle()
    toast('Recording did not start. Press Record to try again.', 'error')
  }, START_WITHIN_MS)
  recording.on('recordingUpdate', settle)
}
