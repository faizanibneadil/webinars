import type { PayloadRequest } from 'payload'

import { type ActionResult, fail, ok } from '@/lib/actionResult'
import type { RecordingState } from './types'
import { withRealtimeErrors } from './realtimeErrors'
import { requireStaff } from './requireStaff'
import { startClassRecording } from './startClassRecording'
import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { ensureMeeting } from '@/lib/realtimekit/ensureMeeting'
import { getActiveRecording, stopRecording } from '@/lib/realtimekit/api/recordings'

/** Staff: start or stop recording a live class. */
export const controlRecording = (
  req: PayloadRequest,
  id: unknown,
  action: unknown,
): Promise<ActionResult<{ recording: RecordingState }>> =>
  withRealtimeErrors(req, async () => {
    const staff = await requireStaff(req, id)
    if (staff.ok === false) return staff.failure
    const { webinar } = staff
    if (action !== 'start' && action !== 'stop')
      return fail(400, 'action must be "start" or "stop".')
    if (!isRealtimeConfigured()) {
      return fail(503, 'Live classes are not set up yet.', { code: 'realtime_not_configured' })
    }
    if (webinar.status !== 'live') return fail(409, 'Recording only works while the class is live.')
    const meetingId = await ensureMeeting(req, webinar)
    const active = await getActiveRecording(meetingId)
    if (action === 'start') {
      if (active) return ok({ recording: { id: active.id, status: active.status } })
      const rec = await startClassRecording(webinar.id, meetingId)
      return ok({ recording: { id: rec.id, status: rec.status } })
    }
    if (!active) return ok({ recording: null })
    const rec = await stopRecording(active.id)
    return ok({ recording: { id: rec?.id ?? active.id, status: rec?.status ?? 'UPLOADING' } })
  })
