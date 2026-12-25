'use server'

import type { ActionResult } from '@/lib/actionResult'

import { runAction } from './context'
import type { JoinData, LiveStatusData, RecordingState } from '@/services/liveClass/types'
import { joinWebinar } from '@/services/liveClass/joinWebinar'
import { getLiveStatus } from '@/services/liveClass/getLiveStatus'
import { startWebinar } from '@/services/liveClass/startWebinar'
import { endWebinarAsStaff } from '@/services/liveClass/endWebinarAsStaff'
import { setStudentRemoved } from '@/services/liveClass/setStudentRemoved'
import { getRecordingState } from '@/services/liveClass/getRecordingState'
import { controlRecording } from '@/services/liveClass/controlRecording'
import { syncRecordings } from '@/services/liveClass/syncRecordings'
import { setStageImage } from '@/services/liveClass/setStageImage'

// Live classes: the same server functions as the /api/webinars/:id/... endpoints
// (src/services/liveClass/), called for the logged-in person.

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

/** Staff: end the class for everyone (`force`: admins, when its room cannot be closed). */
export async function endClass(id: number, opts: { force?: boolean } = {}) {
  return runAction((req) => endWebinarAsStaff(req, id, { force: opts?.force === true }))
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

/** Staff: the image the stage shows while camera and screen are off (null: the thumbnail). */
export async function setClassStageImage(
  id: number,
  mediaId: number | null,
): Promise<ActionResult<{ url: string | null }>> {
  return runAction((req) => setStageImage(req, id, mediaId))
}
