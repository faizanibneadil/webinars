import { loadSdk } from '@/components/LiveRoom/joinFlow'
import type { Meeting } from '@/components/LiveRoom/useMeeting'
import type { RecorderClass } from '@/services/liveClass/loadRecorderClass'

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
 * also ends the recording when the class ends or everyone has left for a minute.
 */
export async function startFilming(room: RecorderClass, mock: boolean): Promise<Meeting> {
  // Loaded before anything slow: loading it tells the recorder this page is going to film
  const { RealtimeKitRecording } = await import('@cloudflare/realtimekit-recording-sdk')
  const recording = new RealtimeKitRecording({})
  const meeting = await openMeeting(room, mock)
  const joined = new Promise((resolve) => meeting.self.on('roomJoined', resolve))
  await recording.init(meeting) // joins the class too
  await joined
  return meeting
}
