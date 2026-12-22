import { startRecording } from '@/lib/realtimekit/api/recordings'
import { recorderUrl } from '@/lib/realtimekit/recordings/recorderPage'

/** Starts recording a class: only its stage is filmed, plus everyone's sound. */
export const startClassRecording = async (webinarId: number, meetingId: string) =>
  startRecording(meetingId, `webinar-${webinarId}`, await recorderUrl(webinarId))
