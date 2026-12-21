import { getPayload, handleEndpoints, Payload } from 'payload'
import config from '@/payload.config'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { isStartMissed } from '@/utilities/isStartMissed'
import { displayStatus } from '@/utilities/displayStatus'
import { countActiveHostedClasses } from '@/utilities/countActiveHostedClasses'

// Removing a teacher, the teacher request time, and missed class starts.

const prefix = `t8q_${Date.now()}_`
let payload: Payload
const users: number[] = []
const webinars: number[] = []

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any

const call = (method: string, path: string, body: unknown, token: string) =>
  handleEndpoints({
    config,
    request: new Request(`http://localhost:3000/api${path}`, {
      method,
      headers: { Authorization: `JWT ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  })

const makeUser = async (name: string, data: Record<string, unknown>) => {
  const user = await payload.create({
    collection: 'users',
    data: {
      username: prefix + name.toLowerCase().replace(/ /g, '.'),
      password: 'password123',
      name,
      ...data,
    } as never,
    overrideAccess: true,
    context: { allowRoleChange: true },
  })
  users.push(user.id)
  const { token } = await payload.login({
    collection: 'users',
    data: { username: user.username!, password: 'password123' },
  })
  return { user, token: token! }
}

const readUser = (id: number) =>
  payload.findByID({ collection: 'users', id, depth: 0, overrideAccess: true })
const readClass = (id: number) =>
  payload.findByID({ collection: 'webinars', id, depth: 0, overrideAccess: true })

const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString()

const makeClass = async (title: string, host: number, status: string, extra = {}) => {
  const w = await payload.create({
    collection: 'webinars',
    data: {
      title: prefix + title,
      duration: 60,
      startTime: inHours(2),
      status,
      accessMode: 'all',
      host,
      ...extra,
    } as never,
    overrideAccess: true,
  })
  webinars.push(w.id)
  return w
}

afterAll(async () => {
  if (webinars.length)
    await payload.delete({
      collection: 'webinars',
      where: { id: { in: webinars } },
      overrideAccess: true,
    })
  if (users.length)
    await payload.delete({
      collection: 'users',
      where: { id: { in: users } },
      overrideAccess: true,
    })
})

describe('removing a teacher', () => {
  let admin: Awaited<ReturnType<typeof makeUser>>

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    admin = await makeUser('Boss Admin', { role: 'admin' })
  })

  it('only admins can remove a teacher', async () => {
    const t = await makeUser('Teach One', { role: 'teacher' })
    const s = await makeUser('Some Student', {})
    const res = await call('POST', `/users/${t.user.id}/remove-teacher`, {}, s.token)
    expect(res.status).toBe(403)
    const self = await call('POST', `/users/${t.user.id}/remove-teacher`, {}, t.token)
    expect(self.status).toBe(403)
    expect((await readUser(t.user.id)).role).toBe('teacher')
  })

  it('remove and cancel ends live classes and cancels scheduled ones', async () => {
    const t = await makeUser('Teach Two', { role: 'teacher' })
    const other = await makeUser('Teach Three', { role: 'teacher' })
    const live = await makeClass('Live', t.user.id, 'live')
    const sched = await makeClass('Sched', t.user.id, 'scheduled')
    const draft = await makeClass('Draft', t.user.id, 'draft')
    // Only a co-host here: the class keeps its own host and stays
    const cohosted = await makeClass('Cohost', other.user.id, 'scheduled', {
      coHosts: [t.user.id],
    })

    const counts = await countActiveHostedClasses([t.user.id, other.user.id])
    expect(counts.get(t.user.id)).toBe(2)
    expect(counts.get(other.user.id)).toBe(1)

    const res = await call(
      'POST',
      `/users/${t.user.id}/remove-teacher`,
      { classes: 'cancel' },
      admin.token,
    )
    const body: Json = await res.json()
    expect(res.status).toBe(200)
    expect([body.ended, body.cancelled]).toEqual([1, 1])

    const u = await readUser(t.user.id)
    expect([u.role, u.teacherStatus]).toEqual(['student', 'removed'])
    expect((await readClass(live.id)).status).toBe('ended')
    expect((await readClass(sched.id)).status).toBe('cancelled')
    expect((await readClass(draft.id)).status).toBe('draft')
    expect((await readClass(cohosted.id)).status).toBe('scheduled')
  })

  it('remove and keep classes leaves classes; removed person cannot ask again alone', async () => {
    const t = await makeUser('Teach Four', { role: 'teacher' })
    const sched = await makeClass('Keep', t.user.id, 'scheduled')
    const res = await call(
      'POST',
      `/users/${t.user.id}/remove-teacher`,
      { classes: 'keep' },
      admin.token,
    )
    expect(res.status).toBe(200)
    expect((await readClass(sched.id)).status).toBe('scheduled')
    expect((await readUser(t.user.id)).teacherStatus).toBe('removed')

    await call('PATCH', `/users/${t.user.id}`, { teacherStatus: 'pending' }, t.token)
    expect((await readUser(t.user.id)).teacherStatus).toBe('removed')

    // Admin lets them ask again
    await call('PATCH', `/users/${t.user.id}`, { teacherStatus: 'none' }, admin.token)
    await call('PATCH', `/users/${t.user.id}`, { teacherStatus: 'pending' }, t.token)
    expect((await readUser(t.user.id)).teacherStatus).toBe('pending')
  })

  it('turning a teacher into a student in the admin panel marks access as removed', async () => {
    const t = await makeUser('Teach Five', { role: 'teacher' })
    const res = await call('PATCH', `/users/${t.user.id}`, { role: 'student' }, admin.token)
    expect(res.status).toBe(200)
    const u = await readUser(t.user.id)
    expect([u.role, u.teacherStatus]).toEqual(['student', 'removed'])
  })

  it('the request time is set on asking and not moved by later edits', async () => {
    const s = await makeUser('Asker One', { teacherStatus: 'pending' })
    const first = (await readUser(s.user.id)).teacherRequestedAt
    expect(first).toBeTruthy()

    await new Promise((r) => setTimeout(r, 20))
    await call(
      'PATCH',
      `/users/${s.user.id}`,
      { name: 'Asker Renamed', teacherRequestedAt: '2000-01-01T00:00:00.000Z' },
      s.token,
    )
    const after = await readUser(s.user.id)
    expect(after.name).toBe('Asker Renamed')
    expect(after.teacherRequestedAt).toBe(first)

    // A student asking later gets a later time
    const late = await makeUser('Asker Two', {})
    await call('PATCH', `/users/${late.user.id}`, { teacherStatus: 'pending' }, late.token)
    const lateAt = (await readUser(late.user.id)).teacherRequestedAt
    expect(new Date(lateAt!).getTime()).toBeGreaterThan(new Date(first!).getTime())
  })

  it('a scheduled class whose start went by shows as missed', () => {
    const past = { status: 'scheduled' as const, startTime: inHours(-3) }
    const soon = { status: 'scheduled' as const, startTime: inHours(1) }
    expect(isStartMissed(past)).toBe(true)
    expect(displayStatus(past)).toBe('missed')
    expect(displayStatus(soon)).toBe('scheduled')
    expect(displayStatus({ status: 'live', startTime: inHours(-3) })).toBe('live')
  })
})

describe('classes of a removed teacher', () => {
  it('stay editable by an admin (cancel, hand to another teacher)', async () => {
    payload = await getPayload({ config: await config })
    const admin = await makeUser('Second Admin', { role: 'admin' })
    const t = await makeUser('Teach Six', { role: 'teacher' })
    const other = await makeUser('Teach Seven', { role: 'teacher' })
    const w = await makeClass('Handover', t.user.id, 'scheduled')
    await call('POST', `/users/${t.user.id}/remove-teacher`, { classes: 'keep' }, admin.token)

    let res = await call('PATCH', `/webinars/${w.id}`, { duration: 90 }, admin.token)
    expect(res.status).toBe(200)
    // A removed person can't be made host again
    res = await call('PATCH', `/webinars/${w.id}`, { host: other.user.id }, admin.token)
    expect(res.status).toBe(200)
    res = await call('PATCH', `/webinars/${w.id}`, { host: t.user.id }, admin.token)
    expect(res.status).toBe(400)
  })
})
