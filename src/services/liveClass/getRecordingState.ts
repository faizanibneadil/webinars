import type { PayloadRequest } from 'payload'

import { type ActionResult, ok } from '@/lib/actionResult'
import type { RecordingState } from './types'
import { listImportJobs } from '@/lib/realtimekit/recordings/listImportJobs'
import { withRealtimeErrors } from './realtimeErrors'
import { requireStaff } from './requireStaff'
import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { getActiveRecording } from '@/lib/realtimekit/api/recordings'

/** Staff: the active recording (if any) and the recording copy jobs of the class. */
export const getRecordingState = (
  req: PayloadRequest,
  id: unknown,
): Promise<
  ActionResult<{ recording: RecordingState; imports: Awaited<ReturnType<typeof listImportJobs>> }>
> =>
  withRealtimeErrors(req, async () => {
    const staff = await requireStaff(req, id)
    if (staff.ok === false) return staff.failure
    const { webinar } = staff
    const imports = await listImportJobs(req.payload, webinar.id)
    if (!webinar.meetingId || !isRealtimeConfigured()) return ok({ recording: null, imports })
    const active = await getActiveRecording(webinar.meetingId)
    return ok({
      recording: active ? { id: active.id, status: active.status } : null,
      imports,
    })
  })
