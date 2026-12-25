import type { Endpoint } from 'payload'

import { toResponse } from '@/utilities/toResponse'
import { joinWebinar } from '@/services/liveClass/joinWebinar'
import { readBody, routeId } from './responses'
import { getLiveStatus } from '@/services/liveClass/getLiveStatus'
import { startWebinar } from '@/services/liveClass/startWebinar'
import { endWebinarAsStaff } from '@/services/liveClass/endWebinarAsStaff'
import { setStudentRemoved } from '@/services/liveClass/setStudentRemoved'
import { getRecordingState } from '@/services/liveClass/getRecordingState'
import { controlRecording } from '@/services/liveClass/controlRecording'
import { syncRecordings } from '@/services/liveClass/syncRecordings'

const join: Endpoint = {
  path: '/:id/join',
  method: 'post',
  handler: async (req) => toResponse(await joinWebinar(req, routeId(req))),
}

const liveStatus: Endpoint = {
  path: '/:id/live-status',
  method: 'get',
  handler: async (req) => {
    const result = await getLiveStatus(req, routeId(req))
    return toResponse(result, result.ok ? { 'Cache-Control': 'private, max-age=5' } : undefined)
  },
}

const start: Endpoint = {
  path: '/:id/start',
  method: 'post',
  handler: async (req) => {
    const body = await readBody<{ restart: boolean }>(req)
    return toResponse(await startWebinar(req, routeId(req), { restart: body.restart === true }))
  },
}

const end: Endpoint = {
  path: '/:id/end',
  method: 'post',
  handler: async (req) => {
    const body = await readBody<{ force: boolean }>(req)
    return toResponse(await endWebinarAsStaff(req, routeId(req), { force: body.force === true }))
  },
}

const removeStudent: Endpoint = {
  path: '/:id/remove-student',
  method: 'post',
  handler: async (req) => {
    const body = await readBody<{ userId: unknown; allow: unknown }>(req)
    return toResponse(await setStudentRemoved(req, routeId(req), body))
  },
}

const recordingStatus: Endpoint = {
  path: '/:id/recording',
  method: 'get',
  handler: async (req) => toResponse(await getRecordingState(req, routeId(req))),
}

const recordingControl: Endpoint = {
  path: '/:id/recording',
  method: 'post',
  handler: async (req) => {
    const body = await readBody<{ action: string }>(req)
    return toResponse(await controlRecording(req, routeId(req), body.action))
  },
}

const syncRecordingsEndpoint: Endpoint = {
  path: '/:id/recordings/sync',
  method: 'post',
  handler: async (req) => toResponse(await syncRecordings(req, routeId(req))),
}

export const webinarEndpoints: Endpoint[] = [
  join,
  liveStatus,
  start,
  end,
  removeStudent,
  recordingStatus,
  recordingControl,
  syncRecordingsEndpoint,
]
