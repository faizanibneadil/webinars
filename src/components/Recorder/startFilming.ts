import { loadSdk } from '@/components/LiveRoom/joinFlow'
import type { Meeting } from '@/components/LiveRoom/useMeeting'
import type { RecorderClass } from '@/services/liveClass/loadRecorderClass'

/**
 * How long filming goes on with no teacher and no speaking student in class. The recording SDK
 * counts only them, not listening students, so its own 1 minute would end the recording when
 * the teacher's internet drops for a little longer.
 */
const KEEP_FILMING_MS = 10 * 60_000

/** The recorder's own way into the class: hidden from everyone, with no mic or camera. */
const openMeeting = async (room: RecorderClass, mock: boolean): Promise<Meeting> => {
  if (mock) {
    const { createMockMeeting } = await import('@/components/LiveRoom/mockMeeting')
    const me = { id: 0, name: 'Recorder' }
    return createMockMeeting('viewer', me, room, {}) as unknown as Meeting
  }
  // RealtimeKit adds the token to the address when it opens the page
  const authToken = new URLSearchParams(window.location.search).get('authToken')
  if (!authToken) throw new Error('No authToken in the address')
  const { default: RealtimeKitClient } = await loadSdk()
  return RealtimeKitClient.init({ authToken, defaults: { audio: false, video: false } })
}

/**
 * Joins the class and tells the cloud recorder to start filming this page. The recording SDK
 * also ends the recording: at once when the class ends, or after KEEP_FILMING_MS.
 */
export async function startFilming(room: RecorderClass, mock: boolean): Promise<Meeting> {
  // Loaded before anything slow: loading it tells the recorder this page is going to film
  const { RealtimeKitRecording } = await import('@cloudflare/realtimekit-recording-sdk')
  const recording = new RealtimeKitRecording({ autoStop: true, waitTimeMs: KEEP_FILMING_MS })
  const meeting = await openMeeting(room, mock)
  const joined = new Promise((resolve) => meeting.self.on('roomJoined', resolve))
  await recording.init(meeting) // joins the class too
  await joined
  return meeting
}
