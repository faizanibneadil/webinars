import { getPayload, Payload, type PayloadRequest } from 'payload'
import config from '@/payload.config'
import { generateKeyPairSync, createSign } from 'node:crypto'

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { realtimeRootEndpoints, webinarEndpoints } from '@/realtime/endpoints'
import { enforceD1Limits } from '../helpers/d1Limits'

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
const realFetch = globalThis.fetch

const mockFetch = async (input: any, init: any = {}) => {
  const url = new URL(
    input instanceof URL ? input.href : typeof input === 'string' ? input : input.url,
  )
  if (url.href.startsWith('https://files.test/')) {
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
  if (method === 'PATCH' && path.startsWith('/meetings/'))
    return ok({ id: path.split('/')[2], status: body.status })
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

const webhook = (event: object, signature?: string) => {
  const raw = JSON.stringify(event)
  return call(realtimeRootEndpoints, '/realtimekit/webhook', 'post', {
    raw,
    headers: { 'rtk-signature': signature ?? sign(raw) },
  })
}

describe('RealtimeKit integration', () => {
  let teacher: any, coHost: any, student: any, outsider: any, admin: any
  let webinar: any

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    enforceD1Limits(payload)
    process.env.REALTIMEKIT_ACCOUNT_ID = 'acc'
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
    const res = await webhook({ event: 'meeting.started', meeting: { id: webinar.meetingId } })
    expect(res.body.result).toBe('recording started')
    expect(calls).toContainEqual({
      method: 'POST',
      path: '/recordings',
      body: { meeting_id: webinar.meetingId, file_name_prefix: `webinar-${webinar.id}` },
    })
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
    expect((await webhook(event)).body.result).toBe('imported')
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
    expect(res.body.results[0]).toMatchObject({ id: 'rec-sync', status: 'imported' })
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
