import type { Webinar } from '@/payload-types'

// The live-class operations behind both the REST endpoints (src/endpoints/realtimekit/) and
// the server actions (src/actions/live.ts). Each takes the Payload request of the person
// acting (`req.user`) and returns a plain result instead of a Response, so both paths answer
// exactly the same. RealtimeKit failures become results too (realtime_busy, realtime_error,
// realtime_not_configured); any other error is thrown to the caller.

export type PublicWebinar = Pick<
  Webinar,
  'id' | 'title' | 'status' | 'startTime' | 'duration' | 'features'
>

export type RecordingState = { id: string; status: string } | null

export type LiveStatusData = {
  status: Webinar['status']
  startTime: string | null
  canJoin: boolean
}

export type JoinData = {
  authToken: string
  participantId: string
  role: 'presenter' | 'viewer'
  preset: string
  expiresOn: string
  meetingId?: string
  webinar: PublicWebinar
}
