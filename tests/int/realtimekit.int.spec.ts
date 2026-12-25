import { getPayload, Payload, type PayloadRequest } from 'payload'
import config from '@/payload.config'
import { generateKeyPairSync, createSign } from 'node:crypto'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { presetDefinitions } from '@/lib/realtimekit/presets'
import { enforceD1Limits } from '../helpers/d1Limits'
import { listMeetingRecordings } from '@/lib/realtimekit/api/recordings'
import { resetWebhookKeyCache } from '@/lib/realtimekit/webhook/verifyWebhookSignature'
import { recordingFilename } from '@/lib/realtimekit/recordings/importJobs'
import { recorderKey, recorderUrl } from '@/lib/realtimekit/recordings/recorderPage'
import { loadRecorderClass } from '@/services/liveClass/loadRecorderClass'
import { queueRecordingImport } from '@/lib/realtimekit/recordings/queueRecordingImport'
import { runImportJob } from '@/lib/realtimekit/recordings/runImportJob'
import { webinarEndpoints } from '@/endpoints/realtimekit/webinarEndpoints'
import { removeTeacherAccess } from '@/services/teachers'
import { liveErrorText } from '@/collections/Webinars/utilities/liveErrorText'
import { ApiError } from '@/lib/actionResult'
import { cronKey } from '@/endpoints/realtimekit/cronEndpoint'
import { realtimeRootEndpoints } from '@/endpoints/realtimekit'

// RealtimeKit integration: the RealtimeKit REST API is mocked (fetch), the webhook signature
// is checked with a test RSA key (REALTIMEKIT_WEBHOOK_PUBLIC_KEY).

let payload: Payload
const prefix = `rtk_${Date.now()}_`
const users: number[] = []
const webinars: number[] = []

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const sign = (body: string) =>
  createSign('RSA-SHA256').update(body).sign(privateKey).toString('base64')

const RTK = 'https://api.cloudflare.com/client/v4/accounts/acc/realtime/kit/app'
type Call = { method: string; path: string; body: any }
let calls: Call[] = []
let activeRecording: any = null
let meetingCounter = 0
let participantsList: { id: string; custom_participant_id: string }[] = []
const realFetch = globalThis.fetch

// A "big" recording (3 parts of 5 MiB) served with HTTP Range support
const MiB = 1024 * 1024
const BIG = new Uint8Array(11 * MiB + 123).map((_, i) => (i * 31 + 7) % 251)
let fileRequests: { url: string; range: string | null }[] = []
let failNext = 0
/** HTTP status RealtimeKit answers when a meeting is closed (0: it works) */
let closeFails = 0
let keyUrlCalls = 0
let manyRecordings = false
const KEY_URL = 'https://api.realtime.cloudflare.com/.well-known/webhooks.json'

const serveFile = (data: Uint8Array, range: string | null) => {
  const m = range?.match(/bytes=(\d+)-(\d+)/)
  if (!m) {
    return new Response(data.slice(), {
      headers: { 'content-type': 'video/mp4', 'content-length': String(data.length) },
    })
  }
  const start = Number(m[1])
  const end = Math.min(Number(m[2]), data.length - 1)
  return new Response(data.slice(start, end + 1), {
    status: 206,
    headers: {
      'content-type': 'video/mp4',
      'content-length': String(end - start + 1),
      'content-range': `bytes ${start}-${end}/${data.length}`,
    },
  })
}

const mockFetch = async (input: any, init: any = {}) => {
  const url = new URL(
    input instanceof URL ? input.href : typeof input === 'string' ? input : input.url,
  )
  if (url.href === KEY_URL) {
    keyUrlCalls++
    return Response.json({
      data: { publicKey: publicKey.export({ type: 'spki', format: 'pem' }).toString() },
    })
  }
  if (url.href.startsWith('https://files.test/')) {
    const range = new Headers(init.headers).get('range')
    fileRequests.push({ url: url.href, range })
    if (failNext > 0) {
      failNext--
      return new Response('boom', { status: 500 })
    }
    if (url.pathname.startsWith('/big')) return serveFile(BIG, range)
    return new Response(new Uint8Array([1, 2, 3, 4, 5]), {
      headers: { 'content-type': 'video/mp4', 'content-length': '5' },
    })
  }
  if (!url.href.startsWith(RTK)) return realFetch(input, init)
  const path = url.pathname.split('/realtime/kit/app')[1]
  const method = init.method || 'GET'
  const body = init.body ? JSON.parse(init.body) : undefined
  calls.push({ method, path, body })
  const ok = (data: any) => Response.json({ success: true, data })
  if (method === 'POST' && path === '/meetings') return ok({ id: `meeting-${++meetingCounter}` })
  if (closeFails && method === 'PATCH' && body.status === 'INACTIVE')
    return Response.json(
      { success: false, error: { message: 'no' } },
      // A long wait makes the client give up on a 429 at once
      { status: closeFails, headers: { 'retry-after': '30' } },
    )
  if (method === 'PATCH' && path.startsWith('/meetings/'))
    return ok({ id: path.split('/')[2], status: body.status })
  if (method === 'GET' && path.endsWith('/participants')) {
    const page = Number(url.searchParams.get('page_no') || 1)
    return ok(page === 1 ? participantsList : [])
  }
  if (method === 'DELETE' && path.includes('/participants/')) return ok({})
  if (method === 'POST' && path.endsWith('/participants')) {
    return ok({
      id: `p-${body.custom_participant_id}`,
      token: `token-${body.custom_participant_id}-${body.preset_name}`,
    })
  }
  if (path.startsWith('/recordings/active-recording/')) {
    return activeRecording
      ? ok(activeRecording)
      : Response.json({ success: false, error: { message: 'none' } }, { status: 404 })
  }
  if (method === 'POST' && path === '/recordings') {
    activeRecording = { id: 'rec-live', status: 'RECORDING' }
    return ok(activeRecording)
  }
  if (method === 'PUT' && path.startsWith('/recordings/')) {
    activeRecording = null
    return ok({ id: path.split('/')[2], status: 'UPLOADING' })
  }
  if (method === 'GET' && path === '/recordings' && manyRecordings) {
    const page = Number(url.searchParams.get('page_no') || 1)
    const count = page === 1 ? 100 : page === 2 ? 1 : 0
    return ok(
      Array.from({ length: count }, (_, i) => ({
        id: `many-${page}-${i}`,
        status: 'ERRORED',
        meeting_id: url.searchParams.get('meeting_id'),
      })),
    )
  }
  if (method === 'GET' && path === '/recordings') {
    return ok([
      {
        id: 'rec-sync',
        status: 'UPLOADED',
        meeting_id: url.searchParams.get('meeting_id'),
        download_url: 'https://files.test/b.mp4',
        file_size: 5,
      },
    ])
  }
  return Response.json(
    { success: false, error: { message: `unmocked ${method} ${path}` } },
    { status: 500 },
  )
}

const makeUser = async (name: string, role: 'admin' | 'teacher' | 'student') => {
  const doc = await payload.create({
    collection: 'users',
    data: {
      username: prefix + name,
      name,
      password: 'secret123',
      role,
      teacherStatus: role === 'teacher' ? 'approved' : 'none',
    } as any,
    overrideAccess: true,
    context: { allowRoleChange: true },
  })
  users.push(doc.id)
  return doc
}

const endpoint = (list: any[], path: string, method: string) =>
  list.find((e) => e.path === path && e.method === method)

const call = async (
  list: any[],
  path: string,
  method: string,
  opts: {
    user?: any
    id?: number
    body?: any
    raw?: string
    headers?: Record<string, string>
  } = {},
) => {
  const raw = opts.raw ?? (opts.body ? JSON.stringify(opts.body) : '')
  const req = {
    payload,
    user: opts.user ?? null,
    context: {},
    routeParams: opts.id ? { id: String(opts.id) } : {},
    headers: new Headers(opts.headers ?? {}),
    url: 'http://localhost:3000/api/x',
    json: async () => JSON.parse(raw || '{}'),
    arrayBuffer: async () => new TextEncoder().encode(raw).buffer,
  } as unknown as PayloadRequest
  const res: Response = await endpoint(list, path, method).handler(req)
  return { status: res.status, body: (await res.json()) as any }
}

const webhook = (event: object, signature?: string, extra: Record<string, string> = {}) => {
  const raw = JSON.stringify(event)
  return call(realtimeRootEndpoints, '/realtimekit/webhook', 'post', {
    raw,
    headers: { 'rtk-signature': signature ?? sign(raw), ...extra },
  })
}

describe('RealtimeKit integration', () => {
  let teacher: any, coHost: any, student: any, outsider: any, admin: any
  let webinar: any

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    enforceD1Limits(payload)
    process.env.REALTIMEKIT_ACCOUNT_ID = 'acc'
    process.env.PUBLIC_SERVER_URL = 'https://classes.test'
    process.env.REALTIMEKIT_APP_ID = 'app'
    process.env.REALTIMEKIT_API_TOKEN = 'tok'
    process.env.REALTIMEKIT_WEBHOOK_PUBLIC_KEY = publicKey
      .export({ type: 'spki', format: 'pem' })
      .toString()
    vi.stubGlobal('fetch', mockFetch)

    admin = await makeUser('admin', 'admin')
    teacher = await makeUser('teacher', 'teacher')
    coHost = await makeUser('cohost', 'teacher')
    student = await makeUser('student', 'student')
    outsider = await makeUser('outsider', 'student')
    webinar = await payload.create({
      collection: 'webinars',
      data: {
        title: 'Algebra live',
        startTime: new Date().toISOString(),
        duration: 60,
        status: 'draft',
        accessMode: 'selected',
        selectedStudents: [student.id],
        coHosts: [coHost.id],
        features: { attendance: true, autoRecording: true },
      } as any,
      user: teacher,
      overrideAccess: false,
    })
    webinars.push(webinar.id)
  })

  beforeEach(() => {
    calls = []
  })

  afterAll(async () => {
    for (const id of webinars) {
      await payload
        .delete({ collection: 'webinars', id, overrideAccess: true })
        .catch((): null => null)
    }
    await payload
      .delete({
        collection: 'recording-imports',
        where: { id: { exists: true } },
        overrideAccess: true,
      })
      .catch((): null => null)
    await payload
      .delete({
        collection: 'webhook-deliveries',
        where: { id: { exists: true } },
        overrideAccess: true,
      })
      .catch((): null => null)
    await payload
      .delete({
        collection: 'media',
        where: { recordingId: { exists: true } },
        overrideAccess: true,
      })
      .catch((): null => null)
    for (const id of users)
      await payload
        .delete({ collection: 'users', id, overrideAccess: true })
        .catch((): null => null)
    vi.unstubAllGlobals()
    for (const k of [
      'REALTIMEKIT_ACCOUNT_ID',
      'REALTIMEKIT_APP_ID',
      'REALTIMEKIT_API_TOKEN',
      'REALTIMEKIT_WEBHOOK_PUBLIC_KEY',
    ]) {
      delete process.env[k]
    }
  })

  it('creates the meeting when the webinar is scheduled', async () => {
    expect(webinar.meetingId ?? null).toBeNull()
    await payload.update({
      collection: 'webinars',
      id: webinar.id,
      data: { status: 'scheduled' },
      user: teacher,
      overrideAccess: false,
    })
    const fresh = await payload.findByID({
      collection: 'webinars',
      id: webinar.id,
      overrideAccess: true,
    })
    expect(fresh.meetingId).toMatch(/^meeting-/)
    expect(calls.filter((c) => c.path === '/meetings')).toHaveLength(1)
    webinar = fresh
  })

  it('join: students wait until live, outsiders are refused, staff get the presenter preset', async () => {
    const early = await call(webinarEndpoints, '/:id/join', 'post', {
      user: student,
      id: webinar.id,
    })
    expect(early.status).toBe(409)
    expect(early.body.code).toBe('not_started')

    const refused = await call(webinarEndpoints, '/:id/join', 'post', {
      user: outsider,
      id: webinar.id,
    })
    expect(refused.status).toBe(403)

    const anon = await call(webinarEndpoints, '/:id/join', 'post', { id: webinar.id })
    expect(anon.status).toBe(401)

    const host = await call(webinarEndpoints, '/:id/join', 'post', { user: coHost, id: webinar.id })
    expect(host.status).toBe(200)
    expect(host.body.role).toBe('presenter')
    expect(host.body.authToken).toBe(`token-${coHost.id}-webinar_presenter`)
    expect(host.body.meetingId).toBe(webinar.meetingId)
  })

  it('start: only staff; makes it live; then students join as viewers', async () => {
    const denied = await call(webinarEndpoints, '/:id/start', 'post', {
      user: student,
      id: webinar.id,
    })
    expect(denied.status).toBe(403)

    const started = await call(webinarEndpoints, '/:id/start', 'post', {
      user: teacher,
      id: webinar.id,
    })
    expect(started.status).toBe(200)
    expect(started.body.webinar.status).toBe('live')
    expect(calls).toContainEqual({
      method: 'PATCH',
      path: `/meetings/${webinar.meetingId}`,
      body: { status: 'ACTIVE' },
    })

    const viewer = await call(webinarEndpoints, '/:id/join', 'post', {
      user: student,
      id: webinar.id,
    })
    expect(viewer.status).toBe(200)
    expect(viewer.body.role).toBe('viewer')
    expect(viewer.body.preset).toBe('webinar_viewer')
    expect(viewer.body.meetingId).toBeUndefined()
    const add = calls.find((c) => c.path.endsWith('/participants'))!
    expect(add.body.custom_participant_id).toBe(String(student.id))
    expect(add.body.token.expires_on).toBeTruthy()
  })

  it('webhook: rejects bad signatures', async () => {
    const bad = await webhook(
      { event: 'meeting.started', meeting: { id: webinar.meetingId } },
      'AAAA',
    )
    expect(bad.status).toBe(401)
    const missing = await call(realtimeRootEndpoints, '/realtimekit/webhook', 'post', { raw: '{}' })
    expect(missing.status).toBe(401)
  })

  it('webhook: meeting.started starts auto recording', async () => {
    const res = await webhook({
      event: 'meeting.started',
      meeting: { id: webinar.meetingId, sessionId: 'sess-1' },
    })
    expect(res.body.result).toBe('recording started')
    expect(calls).toContainEqual({
      method: 'POST',
      path: '/recordings',
      body: {
        meeting_id: webinar.meetingId,
        file_name_prefix: `webinar-${webinar.id}`,
        // Our page with only the stage, not RealtimeKit's layout with everyone in it
        url: `https://classes.test/record/${webinar.id}/${await recorderKey(webinar.id)}`,
      },
    })
  })

  it('recorder page: opens a class only with its own key, and gets just the stage data', async () => {
    const req = { payload, user: null, context: {} } as unknown as PayloadRequest
    const key = await recorderKey(webinar.id)
    expect(await loadRecorderClass(req, String(webinar.id), key)).toEqual({
      id: webinar.id,
      whiteboard: true,
      hostId: teacher.id,
      stageImage: null,
    })
    expect(await loadRecorderClass(req, String(webinar.id), 'wrong')).toBeNull()
    expect(await loadRecorderClass(req, String(webinar.id + 1), key)).toBeNull()
    expect(await loadRecorderClass(req, 'x', key)).toBeNull()
  })

  it('webhook: attendance join/leave for students only, idempotent', async () => {
    const joined = {
      event: 'meeting.participantJoined',
      meeting: { id: webinar.meetingId },
      participant: {
        peerId: 'peer-1',
        customParticipantId: String(student.id),
        joinedAt: '2026-12-14T10:00:00.000Z',
      },
    }
    expect((await webhook(joined)).body.result).toBe('joined')
    expect((await webhook(joined)).body.result).toBe('duplicate')
    const hostJoin = {
      ...joined,
      participant: { peerId: 'peer-2', customParticipantId: String(teacher.id) },
    }
    expect((await webhook(hostJoin)).body.result).toBe('not tracked')

    const left = {
      ...joined,
      event: 'meeting.participantLeft',
      participant: { ...joined.participant, leftAt: '2026-12-14T10:30:00.000Z' },
    }
    expect((await webhook(left)).body.result).toBe('left')

    const rows = await payload.find({
      collection: 'attendance',
      where: { webinar: { equals: webinar.id } },
      overrideAccess: true,
    })
    expect(rows.totalDocs).toBe(1)
    expect(rows.docs[0].leftAt).toBe('2026-12-14T10:30:00.000Z')
  })

  it('recording control: start/stop by staff only', async () => {
    const denied = await call(webinarEndpoints, '/:id/recording', 'post', {
      user: student,
      id: webinar.id,
      body: { action: 'start' },
    })
    expect(denied.status).toBe(403)
    const statusRes = await call(webinarEndpoints, '/:id/recording', 'get', {
      user: teacher,
      id: webinar.id,
    })
    expect(statusRes.body.recording.id).toBe('rec-live')
    const stopped = await call(webinarEndpoints, '/:id/recording', 'post', {
      user: teacher,
      id: webinar.id,
      body: { action: 'stop' },
    })
    expect(stopped.body.recording.status).toBe('UPLOADING')
    const again = await call(webinarEndpoints, '/:id/recording', 'post', {
      user: teacher,
      id: webinar.id,
      body: { action: 'start' },
    })
    expect(again.body.recording.id).toBe('rec-live')
    const start = calls.filter((c) => c.method === 'POST' && c.path === '/recordings').at(-1)
    expect(start?.body.url).toBe(await recorderUrl(webinar.id))
  })

  it('webhook: UPLOADED recording -> private media entry in R2, once', async () => {
    const event = {
      event: 'recording.statusUpdate',
      recording: {
        id: 'rec-1',
        status: 'UPLOADED',
        downloadUrl: 'https://files.test/a.mp4',
        fileSize: '5',
        recordingDuration: 42,
        meetingId: webinar.meetingId,
      },
      meeting: { id: webinar.meetingId },
    }
    expect(
      (await webhook({ ...event, recording: { ...event.recording, status: 'RECORDING' } })).body
        .result,
    ).toMatch(/^skipped/)
    // The webhook only queues the copy; it runs after the answer (inline in tests)
    expect((await webhook(event)).body.result).toBe('queued')
    expect((await webhook(event)).body.result).toBe('exists')

    const media = await payload.find({
      collection: 'media',
      where: { recordingId: { equals: 'rec-1' } },
      overrideAccess: true,
      depth: 0,
    })
    expect(media.totalDocs).toBe(1)
    const doc = media.docs[0]
    expect(doc.webinar).toBe(webinar.id)
    expect(doc.showToStudents).toBe(false)
    expect(doc.isPublic).toBe(false)
    expect(doc.owner).toBe(teacher.id)
    expect(doc.mimeType).toBe('video/mp4')
    expect(doc.recordingDuration).toBe(42)

    // Students can't see it until the teacher allows it
    const asStudent = await payload.find({
      collection: 'media',
      where: { id: { equals: doc.id } },
      user: student,
      overrideAccess: false,
    })
    expect(asStudent.totalDocs).toBe(0)
    await payload.update({
      collection: 'media',
      id: doc.id,
      data: { showToStudents: true },
      user: teacher,
      overrideAccess: false,
    })
    const allowed = await payload.find({
      collection: 'media',
      where: { id: { equals: doc.id } },
      user: student,
      overrideAccess: false,
    })
    expect(allowed.totalDocs).toBe(1)
    const outsiderView = await payload.find({
      collection: 'media',
      where: { id: { equals: doc.id } },
      user: outsider,
      overrideAccess: false,
    })
    expect(outsiderView.totalDocs).toBe(0)
  })

  it('sync imports missing recordings', async () => {
    const res = await call(webinarEndpoints, '/:id/recordings/sync', 'post', {
      user: coHost,
      id: webinar.id,
    })
    expect(res.body.results[0]).toMatchObject({ id: 'rec-sync', status: 'queued' })
    const media = await payload.count({
      collection: 'media',
      where: { recordingId: { equals: 'rec-sync' } },
      overrideAccess: true,
    })
    expect(media.totalDocs).toBe(1)
    const again = await call(webinarEndpoints, '/:id/recordings/sync', 'post', {
      user: coHost,
      id: webinar.id,
    })
    expect(again.body.results[0]).toMatchObject({ id: 'rec-sync', status: 'exists' })
    const st = await call(webinarEndpoints, '/:id/recording', 'get', {
      user: teacher,
      id: webinar.id,
    })
    expect(st.body.imports).toContainEqual(
      expect.objectContaining({ recordingId: 'rec-sync', status: 'done', progress: 1 }),
    )
  })

  it('course staff and admins are not counted as attendance', async () => {
    const courseTeacher = await makeUser('courseteacher', 'teacher')
    const courseCo = await makeUser('courseco', 'teacher')
    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'Course',
        teacher: courseTeacher.id,
        coHosts: [courseCo.id],
        accessMode: 'all',
      } as any,
      overrideAccess: true,
    })
    const w = await payload.create({
      collection: 'webinars',
      data: {
        title: 'Course class',
        startTime: new Date().toISOString(),
        duration: 60,
        status: 'scheduled',
        course: course.id,
        accessMode: 'course',
        features: { attendance: true },
      } as any,
      user: courseTeacher,
      overrideAccess: false,
    })
    webinars.push(w.id)
    const fresh = await payload.findByID({ collection: 'webinars', id: w.id, overrideAccess: true })
    const join = (userId: number, peerId: string) =>
      webhook({
        event: 'meeting.participantJoined',
        meeting: { id: fresh.meetingId },
        participant: { peerId, customParticipantId: String(userId) },
      })
    expect((await join(courseCo.id, 'm1-co')).body.result).toBe('not tracked')
    expect((await join(courseTeacher.id, 'm1-t')).body.result).toBe('not tracked')
    expect((await join(admin.id, 'm1-a')).body.result).toBe('not tracked')
    expect((await join(student.id, 'm1-s')).body.result).toBe('joined')
    const rows = await payload.find({
      collection: 'attendance',
      where: { webinar: { equals: w.id } },
      overrideAccess: true,
      depth: 0,
    })
    expect(rows.docs.map((r) => r.student)).toEqual([student.id])
    await payload.delete({ collection: 'webinars', id: w.id, overrideAccess: true })
    await payload.delete({ collection: 'courses', id: course.id, overrideAccess: true })
  })

  it('repeated deliveries (rtk-uuid) are handled once', async () => {
    const event = {
      event: 'meeting.participantJoined',
      meeting: { id: webinar.meetingId },
      participant: { peerId: 'm2-peer', customParticipantId: String(student.id) },
    }
    const first = await webhook(event, undefined, { 'rtk-uuid': 'uuid-m2' })
    expect(first.body.result).toBe('joined')
    const repeat = await webhook(event, undefined, { 'rtk-uuid': 'uuid-m2' })
    // Participant events skip the delivery dedup rows; the unique peer id makes the
    // repeat a no-op instead
    expect(repeat.body.result).toBe('duplicate')
  })

  it('a replayed meeting.started never restarts a recording the teacher stopped', async () => {
    activeRecording = null
    const started = {
      event: 'meeting.started',
      meeting: { id: webinar.meetingId, sessionId: 'sess-2' },
    }
    expect((await webhook(started, undefined, { 'rtk-uuid': 'a' })).body.result).toBe(
      'recording started',
    )
    const stop = await call(webinarEndpoints, '/:id/recording', 'post', {
      user: teacher,
      id: webinar.id,
      body: { action: 'stop' },
    })
    expect(stop.body.recording.status).toBe('UPLOADING')
    calls = []
    // Same session again (retry with a new delivery id, or a replay with no id)
    expect((await webhook(started, undefined, { 'rtk-uuid': 'b' })).body.result).toBe(
      'auto recording already handled',
    )
    expect((await webhook(started)).body.result).toBe('auto recording already handled')
    // Old-style payload without session id: a replay of the same body is caught too
    const noSession = { event: 'meeting.started', meeting: { id: webinar.meetingId, title: 'x' } }
    expect((await webhook(noSession)).body.result).toBe('recording started')
    activeRecording = null
    expect((await webhook(noSession)).body.result).toBe('auto recording already handled')
    expect(calls.filter((c) => c.method === 'POST' && c.path === '/recordings')).toHaveLength(1)
    // A new session (class started again later) records again
    calls = []
    const next = {
      event: 'meeting.started',
      meeting: { id: webinar.meetingId, sessionId: 'sess-3' },
    }
    expect((await webhook(next)).body.result).toBe('recording started')
    activeRecording = null
  })

  it('big recordings are copied in parts, resumable, one run at a time', async () => {
    process.env.RECORDING_PART_SIZE = String(5 * MiB)
    try {
      const rec = {
        id: 'rec-big',
        status: 'UPLOADED' as const,
        download_url: 'https://files.test/big.mp4',
        file_size: BIG.length,
        recording_duration: 600,
      }
      const queued = await queueRecordingImport(payload, webinar, rec)
      expect(queued.status).toBe('queued')
      const jobId = (queued as any).jobId

      // Two runs at once: only one gets the job
      fileRequests = []
      const [a, b] = await Promise.all([
        runImportJob(payload, jobId, Date.now()),
        runImportJob(payload, jobId, Date.now()),
      ])
      expect([a.status, b.status].sort()).toEqual(['busy', 'partial'])
      // Deadline already passed: only the first part was copied
      expect(fileRequests).toHaveLength(1)
      expect(fileRequests[0].range).toBe(`bytes=0-${5 * MiB - 1}`)

      // A download error keeps the job pending for the next run
      failNext = 1
      expect((await runImportJob(payload, jobId, Date.now() + 60_000)).status).toBe('retry')
      let job: any = await payload.findByID({
        collection: 'recording-imports',
        id: jobId,
        overrideAccess: true,
      })
      expect(job).toMatchObject({ status: 'pending', attempts: 1, nextPart: 2 })

      // Next run continues at part 2 and finishes
      fileRequests = []
      const done = await runImportJob(payload, jobId, Date.now() + 60_000)
      expect(done.status).toBe('imported')
      expect(fileRequests.map((r) => r.range)).toEqual([
        `bytes=${5 * MiB}-${10 * MiB - 1}`,
        `bytes=${10 * MiB}-${BIG.length - 1}`,
      ])
      const r2 = (payload.config.custom as any).r2
      const obj = await r2.get(recordingFilename(webinar.id, 'rec-big'))
      const copied = new Uint8Array(await obj.arrayBuffer())
      expect(copied.length).toBe(BIG.length)
      expect(Buffer.from(copied).equals(Buffer.from(BIG))).toBe(true)
      job = await payload.findByID({
        collection: 'recording-imports',
        id: jobId,
        overrideAccess: true,
        depth: 0,
      })
      expect(job.status).toBe('done')
      expect(job.media).toBe(done.mediaId)
      const media = await payload.findByID({
        collection: 'media',
        id: done.mediaId!,
        overrideAccess: true,
        depth: 0,
      })
      expect(media).toMatchObject({
        filesize: BIG.length,
        recordingId: 'rec-big',
        showToStudents: false,
      })

      // Done: a later run or webhook does nothing
      expect((await runImportJob(payload, jobId, Date.now() + 60_000)).status).toBe('busy')
      expect((await queueRecordingImport(payload, webinar, rec)).status).toBe('exists')
    } finally {
      delete process.env.RECORDING_PART_SIZE
    }
  })

  it('webhook answers before the copy; failed copy is retried later, no half media', async () => {
    failNext = 1
    const event = {
      event: 'recording.statusUpdate',
      recording: {
        id: 'rec-retry',
        status: 'UPLOADED',
        downloadUrl: 'https://files.test/c.mp4',
        fileSize: '5',
        meetingId: webinar.meetingId,
      },
      meeting: { id: webinar.meetingId },
    }
    const res = await webhook(event)
    expect(res.status).toBe(200)
    expect(res.body.result).toBe('queued')
    expect(
      (
        await payload.count({
          collection: 'media',
          where: { recordingId: { equals: 'rec-retry' } },
          overrideAccess: true,
        })
      ).totalDocs,
    ).toBe(0)
    // The cron run picks it up (only with the right key, or an admin)
    expect((await call(realtimeRootEndpoints, '/realtimekit/cron', 'post', {})).status).toBe(401)
    expect(
      (await call(realtimeRootEndpoints, '/realtimekit/cron', 'post', { user: teacher })).status,
    ).toBe(403)
    expect(
      (
        await call(realtimeRootEndpoints, '/realtimekit/cron', 'post', {
          headers: { 'x-cron-key': 'wrong' },
        })
      ).status,
    ).toBe(401)
    const cron = await call(realtimeRootEndpoints, '/realtimekit/cron', 'post', {
      headers: { 'x-cron-key': (await cronKey())! },
    })
    expect(cron.status).toBe(200)
    expect(cron.body.results).toContainEqual(
      expect.objectContaining({ recordingId: 'rec-retry', status: 'imported' }),
    )
  })

  it('the webhook key is fetched once and cached', async () => {
    const pem = process.env.REALTIMEKIT_WEBHOOK_PUBLIC_KEY
    delete process.env.REALTIMEKIT_WEBHOOK_PUBLIC_KEY
    resetWebhookKeyCache()
    keyUrlCalls = 0
    try {
      const e = { event: 'meeting.unknownEvent', meeting: { id: webinar.meetingId } }
      expect((await webhook(e)).status).toBe(200)
      expect((await webhook(e)).status).toBe(200)
      expect((await webhook(e, 'AAAA')).status).toBe(401)
      expect(keyUrlCalls).toBe(1)
    } finally {
      process.env.REALTIMEKIT_WEBHOOK_PUBLIC_KEY = pem
      resetWebhookKeyCache()
    }
  })

  it('recordings list is read page by page', async () => {
    manyRecordings = true
    try {
      const list = await listMeetingRecordings('m-many')
      expect(list).toHaveLength(101)
      expect(calls.filter((c) => c.path === '/recordings')).toHaveLength(2)
    } finally {
      manyRecordings = false
    }
  })

  it('status rules for start/end; chat and whiteboard toggles pick the preset', async () => {
    const w = await payload.create({
      collection: 'webinars',
      data: {
        title: 'Rules',
        startTime: new Date().toISOString(),
        duration: 30,
        status: 'draft',
        accessMode: 'all',
        features: { chat: false, whiteboard: false },
      } as any,
      user: teacher,
      overrideAccess: false,
    })
    webinars.push(w.id)
    const start = (body?: object) =>
      call(webinarEndpoints, '/:id/start', 'post', { user: teacher, id: w.id, body })
    const end = () => call(webinarEndpoints, '/:id/end', 'post', { user: teacher, id: w.id })

    const draft = await start()
    expect(draft.status).toBe(409)
    expect(draft.body.code).toBe('draft')
    expect((await end()).status).toBe(409)

    await payload.update({
      collection: 'webinars',
      id: w.id,
      data: { status: 'scheduled' },
      overrideAccess: true,
    })
    expect((await start()).status).toBe(200)

    // Chat off -> viewer preset without chat; whiteboard off -> presenter without plugins
    const viewer = await call(webinarEndpoints, '/:id/join', 'post', { user: student, id: w.id })
    expect(viewer.body.preset).toBe('webinar_viewer_nochat')
    const presenter = await call(webinarEndpoints, '/:id/join', 'post', { user: teacher, id: w.id })
    expect(presenter.body.preset).toBe('webinar_presenter_noboard')

    expect((await end()).body.webinar.status).toBe('ended')
    const ended = await start()
    expect(ended.status).toBe(409)
    expect(ended.body.code).toBe('ended')
    const restarted = await start({ restart: true })
    expect(restarted.status).toBe(200)
    expect(restarted.body.webinar.status).toBe('live')

    await payload.update({
      collection: 'webinars',
      id: w.id,
      data: { status: 'cancelled' },
      overrideAccess: true,
    })
    const cancelledEnd = await end()
    expect(cancelledEnd.status).toBe(409)
    expect(cancelledEnd.body.code).toBe('cancelled')
    const after = await payload.findByID({ collection: 'webinars', id: w.id, overrideAccess: true })
    expect(after.status).toBe('cancelled')

    const byName = Object.fromEntries(presetDefinitions.map((p) => [p.name, p]))
    expect(Object.keys(byName).sort()).toEqual([
      'webinar_presenter',
      'webinar_presenter_noboard',
      'webinar_viewer',
      'webinar_viewer_nochat',
    ])
    expect(byName.webinar_viewer_nochat.permissions.chat.public.can_send).toBe(false)
    expect(byName.webinar_viewer_nochat.permissions.chat.private.can_send).toBe(false)
    expect(byName.webinar_viewer.permissions.chat.public.can_send).toBe(true)
    expect(byName.webinar_presenter_noboard.permissions.plugins.can_start).toBe(false)
    expect(byName.webinar_presenter.permissions.plugins.can_start).toBe(true)
    // Students wait until a teacher lets them in; teachers never wait and can let them in
    for (const name of ['webinar_viewer', 'webinar_viewer_nochat']) {
      expect(byName[name].permissions.waiting_room_type).toBe('SKIP_ON_ACCEPT')
      expect(byName[name].permissions.accept_waiting_requests).toBe(false)
      expect(byName[name].permissions.plugins.can_start).toBe(false)
      expect(byName[name].permissions.plugins.can_close).toBe(false)
    }
    for (const name of ['webinar_presenter', 'webinar_presenter_noboard']) {
      expect(byName[name].permissions.waiting_room_type).toBe('SKIP')
      expect(byName[name].permissions.accept_waiting_requests).toBe(true)
    }
  })

  it('end: closes meeting, stops recording, status ended; students can no longer join', async () => {
    activeRecording = { id: 'rec-live', status: 'RECORDING' }
    const res = await call(webinarEndpoints, '/:id/end', 'post', { user: teacher, id: webinar.id })
    expect(res.status).toBe(200)
    expect(res.body.webinar.status).toBe('ended')
    expect(calls).toContainEqual({
      method: 'PUT',
      path: '/recordings/rec-live',
      body: { action: 'stop' },
    })
    expect(calls).toContainEqual({
      method: 'PATCH',
      path: `/meetings/${webinar.meetingId}`,
      body: { status: 'INACTIVE' },
    })
    const late = await call(webinarEndpoints, '/:id/join', 'post', {
      user: student,
      id: webinar.id,
    })
    expect(late.status).toBe(409)
    expect(late.body.code).toBe('ended')
  })

  describe('a class that is live', () => {
    let id: number
    const status = async () =>
      (await payload.findByID({ collection: 'webinars', id, overrideAccess: true })).status
    const save = (next: string, user: any = teacher) =>
      payload.update({
        collection: 'webinars',
        id,
        data: { status: next } as any,
        user,
        overrideAccess: false,
      })
    const end = () => call(webinarEndpoints, '/:id/end', 'post', { user: teacher, id })

    beforeEach(async () => {
      const w = await payload.create({
        collection: 'webinars',
        data: {
          title: 'Running',
          startTime: new Date().toISOString(),
          duration: 30,
          status: 'scheduled',
          accessMode: 'all',
        } as any,
        user: teacher,
        overrideAccess: false,
      })
      id = w.id
      webinars.push(id)
      await call(webinarEndpoints, '/:id/start', 'post', { user: teacher, id })
      expect(await status()).toBe('live')
    })
    afterEach(() => {
      closeFails = 0
    })

    it('keeps its status when a page opened earlier saves another one', async () => {
      for (const user of [teacher, admin])
        for (const next of ['draft', 'scheduled', 'cancelled', 'ended'])
          await expect(save(next, user)).rejects.toThrow('This class is live now')
      expect(await status()).toBe('live')
      // Other changes still save, also with the status it already has
      await payload.update({
        collection: 'webinars',
        id,
        data: { title: 'Renamed', status: 'live' },
        user: teacher,
        overrideAccess: false,
      })

      expect((await end()).status).toBe(200)
      await expect(save('cancelled')).rejects.toThrow('already ended')
      expect(await status()).toBe('ended')
    })

    it('stays live when the room cannot be closed, and can be ended again', async () => {
      closeFails = 500
      expect((await end()).status).toBe(502)
      expect(await status()).toBe('live')

      // The recording was stopped before the room failed to close: the teacher is told
      activeRecording = { id: 'rec-live', status: 'RECORDING' }
      const failed = await end()
      expect(failed.body.code).toBe('room_not_closed')
      expect(failed.body.error).toMatch(/still live, but its recording has stopped/)
      expect((await end()).body.error).not.toMatch(/recording/)

      closeFails = 429
      const busy = await end()
      expect(busy.status).toBe(503)
      expect(liveErrorText(new ApiError(busy.body.error, 503, {}, busy.body.code))).toMatch(/busy/)
      expect(await status()).toBe('live')

      closeFails = 0
      expect((await end()).status).toBe(200)
      expect(await status()).toBe('ended')
    })

    it('ends when RealtimeKit no longer has the room', async () => {
      closeFails = 404
      expect((await end()).status).toBe(200)
      expect(await status()).toBe('ended')
    })

    it('an admin can end it when its room keeps refusing to close', async () => {
      const force = (user: any) =>
        call(webinarEndpoints, '/:id/end', 'post', { user, id, body: { force: true } })
      closeFails = 403
      expect((await force(teacher)).status).toBe(403)
      expect(await status()).toBe('live')

      const forced = await force(admin)
      expect(forced.status).toBe(200)
      expect(forced.body.warnings).toHaveLength(1)
      expect(await status()).toBe('ended')
    })

    it('its teacher keeps access while the room cannot be closed', async () => {
      const leaving = await makeUser('leaving', 'teacher')
      await payload.update({
        collection: 'webinars',
        id,
        data: { host: leaving.id },
        user: admin,
        overrideAccess: true,
      })
      const remove = () =>
        removeTeacherAccess(
          { payload, user: admin, context: {} } as unknown as PayloadRequest,
          leaving.id,
          {
            classes: 'cancel',
          },
        )
      const planned = await payload.create({
        collection: 'webinars',
        data: {
          title: 'Planned',
          startTime: new Date(Date.now() + 3600_000).toISOString(),
          duration: 30,
          status: 'scheduled',
          accessMode: 'all',
          host: leaving.id,
        } as any,
        user: admin,
        overrideAccess: false,
      })
      webinars.push(planned.id)
      closeFails = 500
      // The other classes are still handled, and the admin is told which one is left
      const refused = await remove()
      expect(refused).toMatchObject({ ok: false, status: 502 })
      expect(refused).toHaveProperty('error', expect.stringMatching(/“Running”.*other classes/))
      expect(await status()).toBe('live')
      expect(
        (await payload.findByID({ collection: 'webinars', id: planned.id, overrideAccess: true }))
          .status,
      ).toBe('cancelled')
      expect(
        (await payload.findByID({ collection: 'users', id: leaving.id, overrideAccess: true }))
          .teacherStatus,
      ).toBe('approved')
      closeFails = 0
      expect(await remove()).toMatchObject({ ok: true, data: { ended: 1 } })
      expect(await status()).toBe('ended')
    })
  })

  it('live and ended are only set by starting and ending a class', async () => {
    const w = await payload.create({
      collection: 'webinars',
      data: {
        title: 'Not started',
        startTime: new Date().toISOString(),
        duration: 30,
        status: 'scheduled',
        accessMode: 'all',
      } as any,
      user: teacher,
      overrideAccess: false,
    })
    webinars.push(w.id)
    const save = (status: 'draft' | 'scheduled' | 'live' | 'ended' | 'cancelled') =>
      payload.update({
        collection: 'webinars',
        id: w.id,
        data: { status },
        user: teacher,
        overrideAccess: false,
      })
    await expect(save('live')).rejects.toThrow('Start class')
    await expect(save('ended')).rejects.toThrow('End class')
    for (const next of ['draft', 'scheduled', 'cancelled', 'draft'] as const)
      expect((await save(next)).status).toBe(next)
  })

  it('a scheduled class cannot be ended', async () => {
    const w = await payload.create({
      collection: 'webinars',
      data: {
        title: 'Never started',
        startTime: new Date(Date.now() + 3600_000).toISOString(),
        duration: 30,
        status: 'scheduled',
        accessMode: 'all',
      } as any,
      user: teacher,
      overrideAccess: false,
    })
    webinars.push(w.id)
    const res = await call(webinarEndpoints, '/:id/end', 'post', { user: teacher, id: w.id })
    expect(res.status).toBe(409)
    expect(res.body.code).toBe('not_started')
    const after = await payload.findByID({ collection: 'webinars', id: w.id, overrideAccess: true })
    expect(after.status).toBe('scheduled')
  })

  it('a removed student cannot join again until let back in', async () => {
    const w = await payload.create({
      collection: 'webinars',
      data: {
        title: 'Remove test',
        startTime: new Date().toISOString(),
        duration: 30,
        status: 'live',
        accessMode: 'all',
        coHosts: [coHost.id],
      } as any,
      user: teacher,
      overrideAccess: false,
    })
    webinars.push(w.id)
    const fresh = await payload.findByID({ collection: 'webinars', id: w.id, overrideAccess: true })
    expect(fresh.meetingId).toBeTruthy()
    const join = () => call(webinarEndpoints, '/:id/join', 'post', { user: student, id: w.id })
    const remove = (user: any, body: object) =>
      call(webinarEndpoints, '/:id/remove-student', 'post', { user, id: w.id, body })

    expect((await join()).status).toBe(200)

    // Only staff; teachers of the class cannot be removed; bad ids refused
    expect((await remove(outsider, { userId: student.id })).status).toBe(403)
    expect((await remove(teacher, { userId: coHost.id })).status).toBe(409)
    expect((await remove(teacher, { userId: 'x' })).status).toBe(400)

    participantsList = [
      { id: 'rtk-student', custom_participant_id: String(student.id) },
      { id: 'rtk-other', custom_participant_id: String(outsider.id) },
    ]
    calls = []
    try {
      const res = await remove(coHost, { userId: student.id })
      expect(res.status).toBe(200)
      expect(res.body.removedStudents).toEqual([student.id])
    } finally {
      participantsList = []
    }
    // Tokens revoked: the participant is deleted in RealtimeKit
    expect(calls).toContainEqual({
      method: 'DELETE',
      path: `/meetings/${fresh.meetingId}/participants/rtk-student`,
      body: undefined,
    })
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(1)

    const refused = await join()
    expect(refused.status).toBe(403)
    expect(refused.body.code).toBe('removed')
    // Students cannot read the list
    const asStudent = await payload.findByID({
      collection: 'webinars',
      id: w.id,
      user: student,
      overrideAccess: false,
    })
    expect(asStudent.removedStudents).toBeUndefined()
    // Nobody can set it through the normal API
    await payload.update({
      collection: 'webinars',
      id: w.id,
      data: { removedStudents: [] } as any,
      user: teacher,
      overrideAccess: false,
    })
    expect((await join()).status).toBe(403)

    const back = await remove(teacher, { userId: student.id, allow: true })
    expect(back.status).toBe(200)
    expect(back.body.removedStudents).toEqual([])
    expect((await join()).status).toBe(200)

    // Two teachers at the same moment: neither change is lost
    const removedNow = async () =>
      (await payload.findByID({ collection: 'webinars', id: w.id, depth: 0, overrideAccess: true }))
        .removedStudents
    await Promise.all([
      remove(teacher, { userId: student.id }),
      remove(coHost, { userId: outsider.id }),
    ])
    expect([...(await removedNow())!].sort()).toEqual([student.id, outsider.id].sort())
    await remove(teacher, { userId: outsider.id, allow: true })
    expect(await removedNow()).toEqual([student.id])
    // Pressing Remove again does not list the student twice
    expect((await remove(coHost, { userId: student.id })).body.removedStudents).toEqual([
      student.id,
    ])
    const kept = await payload.findByID({
      collection: 'webinars',
      id: w.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(kept.coHosts).toEqual([coHost.id])

    // A removal while the class is being saved: the save read the class first, writes it last
    const write = payload.db.updateOne
    payload.db.updateOne = async (args) => {
      payload.db.updateOne = write
      await remove(coHost, { userId: outsider.id })
      return write.call(payload.db, args)
    }
    try {
      await payload.update({
        collection: 'webinars',
        id: w.id,
        data: { title: 'Saved meanwhile' },
        user: teacher,
        overrideAccess: false,
      })
    } finally {
      payload.db.updateOne = write
    }
    expect([...(await removedNow())!].sort()).toEqual([student.id, outsider.id].sort())
  })

  it('meetingId stays hidden from students; setup/status are admin only', async () => {
    const asStudent = await payload.findByID({
      collection: 'webinars',
      id: webinar.id,
      user: student,
      overrideAccess: false,
    })
    expect(asStudent.meetingId).toBeUndefined()
    expect(
      (await call(realtimeRootEndpoints, '/realtimekit/status', 'get', { user: teacher })).status,
    ).toBe(403)
    const st = await call(realtimeRootEndpoints, '/realtimekit/status', 'get', { user: admin })
    expect(st.body.configured).toBe(true)
  })

  it('without RealtimeKit settings: saving works, join says not configured', async () => {
    delete process.env.REALTIMEKIT_API_TOKEN
    try {
      const w = await payload.create({
        collection: 'webinars',
        data: {
          title: 'No rtk',
          startTime: new Date().toISOString(),
          duration: 30,
          status: 'live',
          accessMode: 'all',
        } as any,
        user: teacher,
        overrideAccess: false,
      })
      webinars.push(w.id)
      expect(w.meetingId ?? null).toBeNull()
      const res = await call(webinarEndpoints, '/:id/join', 'post', { user: student, id: w.id })
      expect(res.status).toBe(503)
      expect(res.body.code).toBe('realtime_not_configured')
    } finally {
      process.env.REALTIMEKIT_API_TOKEN = 'tok'
    }
  })
})
