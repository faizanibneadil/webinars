export type Participant = {
  peerId?: string
  customParticipantId?: string
  clientSpecificId?: string
  joinedAt?: string
  leftAt?: string
}

export type WebhookEvent = {
  event: string
  meeting?: { id?: string; sessionId?: string; startedAt?: string; endedAt?: string }
  participant?: Participant
  recording?: {
    id?: string
    recordingId?: string
    status?: string
    downloadUrl?: string
    fileSize?: string | number
    recordingDuration?: number
    startedTime?: string
    meetingId?: string
  }
  reason?: string
}
