import { rtk } from './rtk'

export type RtkMeeting = { id: string; title?: string; status?: 'ACTIVE' | 'INACTIVE' }

export const createMeeting = (title: string) =>
  rtk<RtkMeeting>('/meetings', {
    body: { title: title.slice(0, 200), record_on_start: false, persist_chat: true },
  })

/** ACTIVE lets people join; INACTIVE removes everyone and blocks new joins. */
export const setMeetingStatus = (meetingId: string, status: 'ACTIVE' | 'INACTIVE') =>
  rtk<RtkMeeting>(`/meetings/${meetingId}`, { method: 'PATCH', body: { status } })
