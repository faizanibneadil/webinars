import type { PayloadRequest } from 'payload'

import type { Webinar } from '@/payload-types'
import type { WebhookEvent } from './types'
import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { claimOnce, releaseClaim } from './deliveries'
import { getActiveRecording } from '@/lib/realtimekit/api/recordings'
import { startClassRecording } from '@/services/liveClass/startClassRecording'
import { d1Of } from '@/db/d1Of'
import { handleParticipantEvent, isParticipantEvent } from './attendance'
import { runInBackground } from '@/utilities/runInBackground'
import { findWebinarByMeeting } from './findWebinarByMeeting'
import { queueRecordingImport } from '@/lib/realtimekit/recordings/queueRecordingImport'
import { processRecordingImports } from '@/lib/realtimekit/recordings/processRecordingImports'

/**
 * Auto recording starts at most once per meeting session. A repeated or replayed
 * meeting.started (same session) never restarts a recording the teacher stopped.
 */
const onMeetingStarted = async (
  req: PayloadRequest,
  webinar: Webinar,
  e: WebhookEvent,
  bodyHash: string | null,
) => {
  if (!webinar.features?.autoRecording || !webinar.meetingId || !isRealtimeConfigured()) {
    return 'no auto recording'
  }
  // A replayed request has the same body, so its hash works when no session id is sent
  const session = e.meeting?.sessionId || bodyHash
  if (!session) return 'no session id'
  const key = `autorec:${webinar.meetingId}:${session}`
  if (!(await claimOnce(req, key, e.event))) return 'auto recording already handled'
  try {
    if (await getActiveRecording(webinar.meetingId)) return 'already recording'
    await startClassRecording(webinar.id, webinar.meetingId)
  } catch (err) {
    await releaseClaim(req, key) // let RealtimeKit's retry try again
    throw err
  }
  return 'recording started'
}

/** Closes attendance rows still open when the session ends. */
const onMeetingEnded = async (req: PayloadRequest, webinar: Webinar, e: WebhookEvent) => {
  // Join records exist for every class (attendance shown or not), so always close them
  const leftAt = e.meeting?.endedAt || new Date().toISOString()
  const d1 = d1Of(req)
  if (d1) {
    // One statement instead of a read + write per open row
    await d1
      .prepare(
        'UPDATE attendance SET left_at = ?1, updated_at = ?2 WHERE webinar_id = ?3 AND left_at IS NULL',
      )
      .bind(leftAt, new Date().toISOString(), webinar.id)
      .run()
    return 'closed open attendance'
  }
  await req.payload.update({
    collection: 'attendance',
    where: { and: [{ webinar: { equals: webinar.id } }, { leftAt: { exists: false } }] },
    data: { leftAt },
    overrideAccess: true,
    req,
  })
  return 'closed open attendance'
}

const onRecordingStatus = async (req: PayloadRequest, webinar: Webinar, e: WebhookEvent) => {
  const r = e.recording
  const id = r?.id || r?.recordingId
  if (!r || !id) return 'no recording'
  if (r.status === 'ERRORED') {
    req.payload.logger.error({
      recordingId: id,
      webinarId: webinar.id,
      msg: 'Class recording failed',
    })
  }
  const result = await queueRecordingImport(req.payload, webinar, {
    id,
    status: r.status as any,
    download_url: r.downloadUrl,
    file_size: r.fileSize,
    recording_duration: r.recordingDuration,
    started_time: r.startedTime,
  })
  if (result.status === 'skipped') return `skipped: ${result.reason}`
  if (result.status === 'exists') return 'exists'
  // The copy runs after the answer (big files continue from the cron job)
  const { jobId } = result
  await runInBackground(req.payload, `recording copy ${id}`, () =>
    processRecordingImports(req.payload, { jobIds: [jobId], deadline: Date.now() + 20_000 }),
  )
  return 'queued'
}

export const handleWebhookEvent = async (
  req: PayloadRequest,
  e: WebhookEvent,
  bodyHash: string | null = null,
): Promise<string> => {
  if (isParticipantEvent(e)) return handleParticipantEvent(req, e)
  const webinar =
    (await findWebinarByMeeting(req, e.meeting?.id)) ??
    (await findWebinarByMeeting(req, e.recording?.meetingId))
  if (!webinar) return 'unknown meeting'
  switch (e.event) {
    case 'meeting.started':
      return onMeetingStarted(req, webinar, e, bodyHash)
    case 'meeting.ended':
      return onMeetingEnded(req, webinar, e)
    case 'recording.statusUpdate':
      return onRecordingStatus(req, webinar, e)
    default:
      return 'ignored'
  }
}
