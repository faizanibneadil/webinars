import type { PayloadRequest } from 'payload'

import { type ActionResult, ok } from '@/lib/actionResult'
import { withRealtimeErrors } from './realtimeErrors'
import { requireStaff } from './requireStaff'
import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { listMeetingRecordings } from '@/lib/realtimekit/api/recordings'
import { queueRecordingImport } from '@/lib/realtimekit/recordings/queueRecordingImport'
import { runInBackground } from '@/utilities/runInBackground'
import { processRecordingImports } from '@/lib/realtimekit/recordings/processRecordingImports'

/** Staff: queue + copy finished recordings that are missing. */
export const syncRecordings = (
  req: PayloadRequest,
  id: unknown,
): Promise<
  ActionResult<{
    results: { id: string; status: string; [k: string]: unknown }[]
    background: boolean
  }>
> =>
  withRealtimeErrors(req, async () => {
    const staff = await requireStaff(req, id)
    if (staff.ok === false) return staff.failure
    const { webinar } = staff
    const results: { id: string; status: string; [k: string]: unknown }[] = []
    if (webinar.meetingId && isRealtimeConfigured()) {
      for (const rec of await listMeetingRecordings(webinar.meetingId)) {
        try {
          results.push({ id: rec.id, ...(await queueRecordingImport(req.payload, webinar, rec)) })
        } catch (err) {
          results.push({ id: rec.id, status: 'failed', reason: String(err) })
        }
      }
    }
    // Copy in the background (big files continue from the cron job)
    const mode = await runInBackground(req.payload, `recording sync ${webinar.id}`, () =>
      processRecordingImports(req.payload, {
        webinarId: webinar.id,
        deadline: Date.now() + 20_000,
      }),
    )
    return ok({ results, background: mode === 'background' })
  })
