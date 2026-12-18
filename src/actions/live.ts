'use server'

import type { ActionResult } from '@/lib/actionResult'
import {
  controlRecording,
  endWebinarAsStaff,
  getLiveStatus,
  getRecordingState,
  joinWebinar,
  setStudentRemoved,
  startWebinar,
  syncRecordings,
  type JoinData,
  type LiveStatusData,
  type RecordingState,
} from '@/realtime/service'

import { runAction } from './context'

// Live classes: the same server functions as the /api/webinars/:id/... endpoints
// (src/realtime/service.ts), called for the logged-in person.

/** A participant token for the live room. */
export async function joinClass(id: number): Promise<ActionResult<JoinData>> {
  return runAction((req) => joinWebinar(req, id))
}

/**
 * Waiting room polling: one indexed read and in-memory access checks, no RealtimeKit call
 * and no writes, so it stays quick and never holds up other actions for long.
 */
export async function liveStatus(id: number): Promise<ActionResult<LiveStatusData>> {
  return runAction((req) => getLiveStatus(req, id))
}

/** Staff: open the class (`restart` reopens an ended one). */
export async function startClass(id: number, opts: { restart?: boolean } = {}) {
  return runAction((req) => startWebinar(req, id, { restart: opts?.restart === true }))
}

/** Staff: end the class for everyone. */
export async function endClass(id: number) {
  return runAction((req) => endWebinarAsStaff(req, id))
}

/** Staff: remove a student from the live room, or (`allow`) let them back in. */
export async function setStudentRemoval(
  id: number,
  userId: number,
  opts: { allow?: boolean } = {},
) {
  return runAction((req) => setStudentRemoved(req, id, { userId, allow: opts?.allow === true }))
}

/** Staff: is the class recording right now? */
export async function getRecording(
  id: number,
): Promise<ActionResult<{ recording: RecordingState }>> {
  return runAction(async (req) => {
    const res = await getRecordingState(req, id)
    // The page only needs the recording (imports show on the class page itself)
    return res.ok === true ? { ok: true, data: { recording: res.data.recording } } : res
  })
}

/** Staff: start or stop recording a live class. */
export async function setRecording(
  id: number,
  action: 'start' | 'stop',
): Promise<ActionResult<{ recording: RecordingState }>> {
  return runAction((req) => controlRecording(req, id, action))
}

/** Staff: look for finished recordings that were not copied yet. */
export async function syncClassRecordings(id: number) {
  return runAction((req) => syncRecordings(req, id))
}
