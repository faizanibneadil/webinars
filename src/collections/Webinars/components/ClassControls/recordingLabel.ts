import type { RecordingState } from '@/services/liveClass/types'

/** What the recording switch says. While `running`, its button stops the recording. */
export const recordingLabel = (
  recording: RecordingState,
): { running: boolean; title: string; note: string } => {
  switch (recording?.status) {
    case 'INVOKED':
      return {
        running: true,
        title: 'Recording is starting',
        note: 'It can take up to a minute and a half to begin.',
      }
    case 'RECORDING':
    case 'PAUSED':
      return {
        running: true,
        title: recording.status === 'PAUSED' ? 'Recording is paused' : 'Recording is on',
        note: 'Saved to your recordings after the class.',
      }
    default:
      return {
        running: false,
        title: 'Recording is off',
        note: recording
          ? `Last recording: ${recording.status.toLowerCase()}`
          : 'Saved to your recordings after the class.',
      }
  }
}
