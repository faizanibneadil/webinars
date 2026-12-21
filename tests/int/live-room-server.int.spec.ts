import { getPayload, handleEndpoints, Payload, type PayloadRequest } from 'payload'
import config from '@/payload.config'
import { generateKeyPairSync, createSign } from 'node:crypto'

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { canAccessWebinar } from '@/utilities/canAccessWebinar'
import { canManageWebinar } from '@/utilities/canManageWebinar'
import { webinarRole } from '@/utilities/webinarRole'
import { PRESETS_VERSION, presetDefinitions } from '@/lib/realtimekit/presets'
import { enforceD1Limits } from '../helpers/d1Limits'
import { retryPolicy } from '@/lib/realtimekit/api/rtk'
import { runAppSetup } from '@/lib/realtimekit/appSetup'
import { webinarEndpoints } from '@/endpoints/realtimekit/webinarEndpoints'
import { realtimeRootEndpoints } from '@/endpoints/realtimekit'

// Live room scalability (server side): participant token reuse, 429 backoff, the cheap
// live-status endpoint, slim attendance webhooks and preset tuning. RealtimeKit is mocked.

let payload: Payload
const prefix = `live_${Date.now()}_`
const users: number[] = []
const webinars: number[] = []

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const sign = (body: string) =>
  createSign('RSA-SHA256').update(body).sign(privateKey).toString('base64')

const RTK = 'https://api.cloudflare.com/client/v4/accounts/acc/realtime/kit/app'
type Call = { method: string; path: string; body: any }
let calls: Call[] = []
let meetingCounter = 0
let participantCounter = 0
let tokenCounter = 0
/** Statuses to answer the next RealtimeKit requests with (429 tests) */
let forced: { status: number; retryAfter?: string }[] = []
let presets: { id: string; name: string }[] = []
const realFetch = globalThis.fetch

const mockFetch = async (input: any, init: any = {}) => {
  const url = new URL(
    input instanceof URL ? input.href : typeof input === 'string' ? input : input.url,
  )
  if (!url.href.startsWith(RTK)) return realFetch(input, init)
  const path = url.pathname.split('/realtime/kit/app')[1]
  const method = init.method || 'GET'
  const body = init.body ? JSON.parse(init.body) : undefined
  calls.push({ method, path, body })
  const next = forced.shift()
  if (next) {
    return Response.json(
      { success: false, errors: [{ code: 10429, message: 'Too many requests' }] },
      {
        status: next.status,
        headers: next.retryAfter ? { 'retry-after': next.retryAfter } : {},
      },
    )
  }
  const ok = (data: any) => Response.json({ success: true, data })
  if (method === 'POST' && path === '/meetings') return ok({ id: `test-meeting-${++meetingCounter}` })
  if (method === 'PATCH' && /^\/meetings\/[^/]+$/.test(path)) return ok({ id: path.split('/')[2] })
  if (method === 'GET' && path.endsWith('/participants')) return ok([])
  if (method === 'POST' && path.endsWith('/participants')) {
    return ok({
      id: `p${++participantCounter}-${body.custom_participant_id}`,
      token: `tok${++tokenCounter}-${body.custom_participant_id}-${body.preset_name}`,
    })
  }
  if (method === 'PATCH' && path.includes('/participants/')) return ok({})
  if (method === 'DELETE' && path.includes('/participants/')) return ok({})
  if (method === 'POST' && path.endsWith('/token')) {
    return ok({ token: `tok${++tokenCounter}-refreshed-${path.split('/')[4]}` })
  }
  if (method === 'GET' && path === '/presets') return ok(presets)
  if (method === 'PATCH' && path.startsWith('/presets/')) return ok({ id: path.split('/')[2] })
  if (method === 'POST' && path === '/presets')
    return ok({ id: `pr-${body.name}`, name: body.name })
  if (path.startsWith('/recordings/active-recording/')) {
    return Response.json({ success: false, error: { message: 'none' } }, { status: 404 })
  }
  return Response.json(
    { success: false, error: { message: `unmocked ${method} ${path}` } },
    { status: 500 },
  )
}

const addCalls = () => calls.filter((c) => c.method === 'POST' && c.path.endsWith('/participants'))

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

const makeClass = async (host: any, data: Record<string, unknown>) => {
  const w = await payload.create({
    collection: 'webinars',
    data: {
      title: `${prefix}class`,
      startTime: new Date().toISOString(),
      duration: 60,
      status: 'live',
      accessMode: 'all',
      ...data,
    } as any,
    user: host,
    overrideAccess: false,
  })
  webinars.push(w.id)
  return payload.findByID({ collection: 'webinars', id: w.id, depth: 0, overrideAccess: true })
}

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
  const handler = list.find((e) => e.path === path && e.method === method).handler
  const res: Response = await handler(req)
  return { status: res.status, headers: res.headers, body: (await res.json()) as any }
}

const join = (user: any, id: number) => call(webinarEndpoints, '/:id/join', 'post', { user, id })

const webhook = (event: object) => {
  const raw = JSON.stringify(event)
  return call(realtimeRootEndpoints, '/realtimekit/webhook', 'post', {
    raw,
    headers: { 'rtk-signature': sign(raw) },
  })
}

/* ---------------- D1 statement counter ---------------- */

let queries: string[] = []
let counting = false
const countingProxy = (target: any) =>
  new Proxy(target, {
    get(t, prop) {
      if (prop === 'prepare') {
        return (sql: string) => {
          if (counting) queries.push(sql)
          return t.prepare(sql)
        }
      }
      if (prop === 'batch' || prop === 'exec') {
        return (...args: any[]) => {
          if (counting) queries.push(`${String(prop)}`)
          return t[prop](...args)
        }
      }
      const value = t[prop]
      return typeof value === 'function' ? value.bind(t) : value
    },
  })

/** Counts every D1 statement: Payload's adapter and the raw binding (config.custom.d1) */
const installCounter = () => {
  const session = (payload.db as any).drizzle?.session
  if (session?.client && !session.__countedD1) {
    session.client = countingProxy(session.client)
    session.__countedD1 = true
  }
  const custom = payload.config.custom as { d1?: any; __countedD1?: boolean }
  if (custom.d1 && !custom.__countedD1) {
    custom.d1 = countingProxy(custom.d1)
    custom.__countedD1 = true
  }
}
const measure = async <T>(fn: () => Promise<T>) => {
  queries = []
  counting = true
  try {
    const result = await fn()
    return { result, count: queries.length, queries: [...queries] }
  } finally {
    counting = false
  }
}

describe('live room server', () => {
  let teacher: any, student: any, student2: any, outsider: any, admin: any

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    enforceD1Limits(payload)
    installCounter()
    process.env.REALTIMEKIT_ACCOUNT_ID = 'acc'
    process.env.REALTIMEKIT_APP_ID = 'app'
    process.env.REALTIMEKIT_API_TOKEN = 'tok'
    process.env.REALTIMEKIT_WEBHOOK_PUBLIC_KEY = publicKey
      .export({ type: 'spki', format: 'pem' })
      .toString()
    vi.stubGlobal('fetch', mockFetch)
    retryPolicy.baseMs = 5
    retryPolicy.maxWaitMs = 50
    retryPolicy.budgetMs = 200

    // Rows left by other suites may share reused class ids
    await payload.delete({
      collection: 'realtime-participants',
      where: { id: { exists: true } },
      overrideAccess: true,
    })

    admin = await makeUser('admin', 'admin')
    teacher = await makeUser('teacher', 'teacher')
    student = await makeUser('student', 'student')
    student2 = await makeUser('student2', 'student')
    outsider = await makeUser('outsider', 'student')
  })

  beforeEach(() => {
    calls = []
    forced = []
  })

  afterAll(async () => {
    for (const id of webinars) {
      await payload
        .delete({ collection: 'webinars', id, overrideAccess: true })
        .catch((): null => null)
      await payload
        .delete({
          collection: 'realtime-participants',
          where: { webinarId: { equals: id } },
          overrideAccess: true,
        })
        .catch((): null => null)
    }
    for (const id of users) {
      await payload
        .delete({ collection: 'users', id, overrideAccess: true })
        .catch((): null => null)
    }
    vi.unstubAllGlobals()
    Object.assign(retryPolicy, { baseMs: 400, maxWaitMs: 1500, budgetMs: 3500 })
    for (const k of [
      'REALTIMEKIT_ACCOUNT_ID',
      'REALTIMEKIT_APP_ID',
      'REALTIMEKIT_API_TOKEN',
      'REALTIMEKIT_WEBHOOK_PUBLIC_KEY',
    ]) {
      delete process.env[k]
    }
  })

  it('a rejoin reuses the stored token (0 RealtimeKit calls); never shared between users', async () => {
    const w = await makeClass(teacher, {})
    calls = []
    const first = await join(student, w.id)
    expect(first.status).toBe(200)
    expect(addCalls()).toHaveLength(1)

    calls = []
    const again = await join(student, w.id)
    expect(again.status).toBe(200)
    expect(again.body.authToken).toBe(first.body.authToken)
    expect(again.body.participantId).toBe(first.body.participantId)
    expect(calls).toHaveLength(0)

    // Another student gets their own participant and token
    const other = await join(student2, w.id)
    expect(other.body.authToken).not.toBe(first.body.authToken)
    expect(other.body.authToken).toContain(`-${student2.id}-`)
    expect(addCalls()).toHaveLength(1)

    // Tokens are never readable through the API, not even by admins
    await expect(
      payload.find({ collection: 'realtime-participants', user: admin, overrideAccess: false }),
    ).rejects.toThrow()
  })

  it('preset change refreshes (PATCH + token), no add; meeting change adds again', async () => {
    const w = await makeClass(teacher, {})
    const first = await join(student, w.id)
    expect(first.body.preset).toBe('webinar_viewer')

    await payload.update({
      collection: 'webinars',
      id: w.id,
      data: { features: { chat: false } },
      overrideAccess: true,
    })
    calls = []
    const noChat = await join(student, w.id)
    expect(noChat.status).toBe(200)
    expect(noChat.body.preset).toBe('webinar_viewer_nochat')
    expect(noChat.body.authToken).not.toBe(first.body.authToken)
    expect(addCalls()).toHaveLength(0)
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      `PATCH /meetings/${w.meetingId}/participants/${first.body.participantId}`,
      `POST /meetings/${w.meetingId}/participants/${first.body.participantId}/token`,
    ])
    expect(calls[0].body.preset_name).toBe('webinar_viewer_nochat')

    // Same preset again: reused
    calls = []
    expect((await join(student, w.id)).body.authToken).toBe(noChat.body.authToken)
    expect(calls).toHaveLength(0)

    // Meeting id changed (e.g. recreated): the participant is added to the new meeting
    await payload.update({
      collection: 'webinars',
      id: w.id,
      data: { meetingId: 'other-test-meeting' } as any,
      overrideAccess: true,
      context: { skipRealtimeMeetingHook: true },
    })
    calls = []
    const moved = await join(student, w.id)
    expect(moved.status).toBe(200)
    expect(addCalls()).toHaveLength(1)
    expect(addCalls()[0].path).toBe('/meetings/other-test-meeting/participants')
  })

  it('role change (student made co-host) switches to the presenter preset', async () => {
    const w = await makeClass(teacher, {})
    const before = await join(student2, w.id)
    expect(before.body.role).toBe('viewer')
    const promoted = await makeUser('promoted', 'teacher')
    const asViewer = await join(promoted, w.id)
    expect(asViewer.body.preset).toBe('webinar_viewer')
    await payload.update({
      collection: 'webinars',
      id: w.id,
      data: { coHosts: [promoted.id] },
      overrideAccess: true,
    })
    calls = []
    const asPresenter = await join(promoted, w.id)
    expect(asPresenter.body.role).toBe('presenter')
    expect(asPresenter.body.preset).toBe('webinar_presenter')
    expect(addCalls()).toHaveLength(0)
    expect(calls[0]).toMatchObject({ method: 'PATCH', body: { preset_name: 'webinar_presenter' } })
  })

  it('removed students get 403 before any stored token; let back in -> added again', async () => {
    const w = await makeClass(teacher, {})
    expect((await join(student, w.id)).status).toBe(200)
    const removed = await call(webinarEndpoints, '/:id/remove-student', 'post', {
      user: teacher,
      id: w.id,
      body: { userId: student.id },
    })
    expect(removed.status).toBe(200)
    const stored = await payload.count({
      collection: 'realtime-participants',
      where: { key: { equals: `${w.id}:${student.id}` } },
      overrideAccess: true,
    })
    expect(stored.totalDocs).toBe(0)
    calls = []
    const refused = await join(student, w.id)
    expect(refused.status).toBe(403)
    expect(refused.body.code).toBe('removed')
    expect(refused.body.authToken).toBeUndefined()
    expect(calls).toHaveLength(0)

    await call(webinarEndpoints, '/:id/remove-student', 'post', {
      user: teacher,
      id: w.id,
      body: { userId: student.id, allow: true },
    })
    calls = []
    expect((await join(student, w.id)).status).toBe(200)
    expect(addCalls()).toHaveLength(1)
  })

  it('end closes the meeting (INACTIVE) and clears tokens; restart refreshes, no add', async () => {
    const w = await makeClass(teacher, {})
    const first = await join(student, w.id)
    calls = []
    const ended = await call(webinarEndpoints, '/:id/end', 'post', { user: teacher, id: w.id })
    expect(ended.status).toBe(200)
    expect(calls).toContainEqual({
      method: 'PATCH',
      path: `/meetings/${w.meetingId}`,
      body: { status: 'INACTIVE' },
    })
    const rows = await payload.find({
      collection: 'realtime-participants',
      where: { webinarId: { equals: w.id } },
      overrideAccess: true,
    })
    expect(rows.docs.length).toBeGreaterThan(0)
    expect(rows.docs.every((r) => !r.token)).toBe(true)

    const restarted = await call(webinarEndpoints, '/:id/start', 'post', {
      user: teacher,
      id: w.id,
      body: { restart: true },
    })
    expect(restarted.status).toBe(200)
    calls = []
    const back = await join(student, w.id)
    expect(back.status).toBe(200)
    expect(back.body.authToken).not.toBe(first.body.authToken)
    expect(addCalls()).toHaveLength(0)
    expect(calls).toEqual([
      {
        method: 'POST',
        path: `/meetings/${w.meetingId}/participants/${first.body.participantId}/token`,
        body: { expires_on: back.body.expiresOn },
      },
    ])
  })

  it('/join builds the access scope once and loads few rows', async () => {
    const w = await makeClass(teacher, { accessMode: 'selected', selectedStudents: [student.id] })
    await join(student, w.id)
    const { result, count, queries: q } = await measure(() => join(student, w.id))
    expect(result.status).toBe(200)
    // webinar + scope (user, enrollments, accessible courses) + stored token
    expect(count).toBeLessThanOrEqual(6)
    expect(q.filter((s) => /from .users./i.test(s)).length).toBeLessThanOrEqual(1)
  })

  it('429: retried with backoff, then 503 "busy" (not 502) when RealtimeKit keeps refusing', async () => {
    const w = await makeClass(teacher, {})
    forced = [{ status: 429 }, { status: 429 }]
    const ok = await join(student, w.id)
    expect(ok.status).toBe(200)
    expect(addCalls()).toHaveLength(3)

    calls = []
    forced = [{ status: 429 }, { status: 429 }, { status: 429 }]
    const busy = await join(student2, w.id)
    expect(busy.status).toBe(503)
    expect(busy.body.code).toBe('realtime_busy')
    expect(busy.headers.get('retry-after')).toBeTruthy()
    expect(calls).toHaveLength(3)

    // A long Retry-After is not waited for
    calls = []
    forced = [{ status: 429, retryAfter: '60' }]
    const long = await join(student2, w.id)
    expect(long.status).toBe(503)
    expect(long.body.retryAfter).toBe(60)
    expect(calls).toHaveLength(1)
  })

  it('live-status: same access as the live page, cheap, private cache header', async () => {
    const live = await makeClass(teacher, {
      accessMode: 'selected',
      selectedStudents: [student.id],
    })
    const draft = await makeClass(teacher, { status: 'draft' })
    const scheduled = await makeClass(teacher, {
      status: 'scheduled',
      startTime: new Date(Date.now() + 3600_000).toISOString(),
    })

    const login = async (u: any) =>
      (
        await payload.login({
          collection: 'users',
          data: { username: u.username, password: 'secret123' },
        })
      ).token!
    const get = async (id: number | string, token?: string) => {
      const res = await handleEndpoints({
        config,
        request: new Request(`http://localhost:3000/api/webinars/${id}/live-status`, {
          headers: token ? { Authorization: `JWT ${token}` } : {},
        }),
      })
      return { status: res.status, headers: res.headers, body: (await res.json()) as any }
    }
    const studentToken = await login(student)

    const ok = await get(live.id, studentToken)
    expect(ok.status).toBe(200)
    expect(ok.body).toEqual({ status: 'live', startTime: live.startTime, canJoin: true })
    expect(ok.headers.get('cache-control')).toBe('private, max-age=5')

    expect((await get(live.id, await login(outsider))).status).toBe(403)
    expect((await get(live.id)).status).toBe(401)
    expect((await get(999999, studentToken)).status).toBe(404)

    // Drafts stay hidden from students; staff see them
    const hidden = await get(draft.id, studentToken)
    expect(hidden.status).toBe(403)
    expect(hidden.body.status).toBeUndefined()
    const staff = await get(draft.id, await login(teacher))
    expect(staff.body).toMatchObject({ status: 'draft', canJoin: true })

    const waiting = await get(scheduled.id, studentToken)
    expect(waiting.body).toMatchObject({ status: 'scheduled', canJoin: false })

    // No RealtimeKit calls, no writes
    calls = []
    const req = { payload, user: student, context: {}, routeParams: { id: String(live.id) } }
    const handler = webinarEndpoints.find((e) => e.path === '/:id/live-status')!.handler
    const { count, queries: q } = await measure(() => handler(req as any) as Promise<Response>)
    expect(calls).toHaveLength(0)
    expect(count).toBeLessThanOrEqual(5)
    expect(q.some((s) => /^\s*(insert|update|delete)/i.test(s))).toBe(false)

    // Removed students cannot join
    await call(webinarEndpoints, '/:id/remove-student', 'post', {
      user: teacher,
      id: live.id,
      body: { userId: student.id },
    })
    expect((await get(live.id, studentToken)).body).toMatchObject({
      status: 'live',
      canJoin: false,
    })
  })

  it('access in memory matches canAccessWebinar / canManageWebinar', async () => {
    const course = await payload.create({
      collection: 'courses',
      data: { title: `${prefix}course`, teacher: teacher.id, accessMode: 'all' } as any,
      overrideAccess: true,
    })
    const classes = [
      await makeClass(teacher, {}),
      await makeClass(teacher, { status: 'draft' }),
      await makeClass(teacher, { accessMode: 'selected', selectedStudents: [student.id] }),
      await makeClass(teacher, { accessMode: 'enrollment' }),
      await makeClass(teacher, { accessMode: 'course', course: course.id }),
    ]
    for (const w of classes) {
      for (const u of [teacher, student, student2, outsider, admin]) {
        const req = { payload, user: u, context: {} } as unknown as PayloadRequest
        const role = await webinarRole(req, w, u)
        expect(role.presenter).toBe(await canManageWebinar(req, w.id, u))
        expect(role.allowed).toBe(role.presenter || (await canAccessWebinar(req, w.id, u)))
      }
    }
    for (const w of classes) {
      await payload.delete({ collection: 'webinars', id: w.id, overrideAccess: true })
    }
    await payload.delete({ collection: 'courses', id: course.id, overrideAccess: true })
  }, 60_000)

  it('participant webhooks cost at most 4 queries; peer id dedupes repeats', async () => {
    const w = await makeClass(teacher, { features: { attendance: true } })
    await join(student, w.id)
    await join(teacher, w.id)
    const joined = (peerId: string, userId: number) => ({
      event: 'meeting.participantJoined',
      meeting: { id: w.meetingId },
      participant: {
        peerId,
        customParticipantId: String(userId),
        joinedAt: '2026-12-15T10:00:00.000Z',
      },
    })
    const left = (peerId: string, userId: number) => ({
      event: 'meeting.participantLeft',
      meeting: { id: w.meetingId },
      participant: {
        peerId,
        customParticipantId: String(userId),
        leftAt: '2026-12-15T10:45:00.000Z',
      },
    })

    const j = await measure(() => webhook(joined(`${prefix}peer-1`, student.id)))
    expect(j.result.body.result).toBe('joined')
    expect(j.count).toBeLessThanOrEqual(4)
    const dup = await measure(() => webhook(joined(`${prefix}peer-1`, student.id)))
    expect(dup.result.body.result).toBe('duplicate')
    expect(dup.count).toBeLessThanOrEqual(4)
    const staff = await measure(() => webhook(joined(`${prefix}peer-t`, teacher.id)))
    expect(staff.result.body.result).toBe('not tracked')
    expect(staff.count).toBeLessThanOrEqual(4)
    const l = await measure(() => webhook(left(`${prefix}peer-1`, student.id)))
    expect(l.result.body.result).toBe('left')
    expect(l.count).toBeLessThanOrEqual(4)
    const again = await webhook(left(`${prefix}peer-1`, student.id))
    expect(again.body.result).toBe('no open row')
    console.log(
      `[live room] webhook D1 statements: joined=${j.count} duplicate=${dup.count} staff=${staff.count} left=${l.count}`,
    )

    const rows = await payload.find({
      collection: 'attendance',
      where: { webinar: { equals: w.id } },
      overrideAccess: true,
      depth: 0,
    })
    expect(rows.totalDocs).toBe(1)
    expect(rows.docs[0]).toMatchObject({
      student: student.id,
      peerId: `${prefix}peer-1`,
      joinedAt: '2026-12-15T10:00:00.000Z',
      leftAt: '2026-12-15T10:45:00.000Z',
    })

    // Attendance off: the join is still recorded (it decides recording access), same cost
    const off = await makeClass(teacher, { features: { attendance: false } })
    const o = await measure(() =>
      webhook({ ...joined(`${prefix}peer-off`, student.id), meeting: { id: off.meetingId } }),
    )
    expect(o.result.body.result).toBe('joined')
    expect(o.count).toBeLessThanOrEqual(4)

    // Without the raw D1 binding the Payload path gives the same results
    const custom = payload.config.custom as { d1?: unknown }
    const d1 = custom.d1
    custom.d1 = undefined
    try {
      expect((await webhook(joined(`${prefix}peer-2`, student.id))).body.result).toBe('joined')
      expect((await webhook(joined(`${prefix}peer-2`, student.id))).body.result).toBe('duplicate')
      expect((await webhook(joined(`${prefix}peer-t2`, teacher.id))).body.result).toBe(
        'not tracked',
      )
      expect((await webhook(left(`${prefix}peer-2`, student.id))).body.result).toBe('left')
    } finally {
      custom.d1 = d1
    }
    // A staff member without a stored preset is still recognised (access rules fallback)
    expect((await webhook(joined(`${prefix}peer-a`, admin.id))).body.result).toBe('not tracked')
  })

  it('preset tuning, and setup updates existing presets when the version changes', async () => {
    const byName = Object.fromEntries(presetDefinitions.map((p) => [p.name, p]))
    expect(byName.webinar_viewer.config.max_video_streams).toEqual({ desktop: 6, mobile: 4 })
    expect(byName.webinar_viewer_nochat.config.max_video_streams).toEqual({ desktop: 6, mobile: 4 })
    expect(byName.webinar_presenter.config.media.video.frame_rate).toBe(20)
    expect(byName.webinar_presenter.config.media.screenshare.frame_rate).toBe(10)
    expect(byName.webinar_viewer.permissions.show_participant_list).toBe(true)

    presets = presetDefinitions.map((p) => ({ id: `id-${p.name}`, name: p.name }))
    const req = { payload, context: {}, url: 'http://localhost:3000/api/x' } as any
    calls = []
    const stale = await runAppSetup(req, { appliedPresetsVersion: 'old' })
    expect(stale.presets.every((p) => p.status === 'updated')).toBe(true)
    expect(stale.presetsVersion).toBe(PRESETS_VERSION)
    const patch = calls.find((c) => c.path === '/presets/id-webinar_viewer')!
    expect(patch.method).toBe('PATCH')
    expect(patch.body.name).toBeUndefined()
    expect(patch.body.config.max_video_streams).toEqual({ desktop: 6, mobile: 4 })

    calls = []
    const current = await runAppSetup(req, { appliedPresetsVersion: PRESETS_VERSION })
    expect(current.presets.every((p) => p.status === 'exists')).toBe(true)
    expect(calls.filter((c) => c.path.startsWith('/presets/'))).toHaveLength(0)
    presets = []
  })
})
