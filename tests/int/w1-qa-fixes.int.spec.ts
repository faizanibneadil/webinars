import { getPayload, Payload } from 'payload'
import config from '@/payload.config'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// W1 QA fix: only admins may filter on staff-only fields (meetingId, picked/removed students).

const prefix = `w1q_${Date.now()}_`
let payload: Payload
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const users: Record<string, any> = {}
let webinarId: number

beforeAll(async () => {
  payload = await getPayload({ config: await config })
  for (const [key, data] of Object.entries({
    a: { role: 'teacher', teacherStatus: 'approved' },
    b: { role: 'teacher', teacherStatus: 'approved' },
    admin: { role: 'admin' },
    s: { role: 'student' },
  })) {
    users[key] = await payload.create({
      collection: 'users',
      data: { username: prefix + key, password: 'password123', name: key, ...data } as never,
      overrideAccess: true,
      context: { allowRoleChange: true },
    })
  }
  const w = await payload.create({
    collection: 'webinars',
    data: {
      title: `${prefix}class`,
      startTime: new Date(Date.now() + 3600_000).toISOString(),
      duration: 60,
      status: 'scheduled',
      accessMode: 'all',
      selectedStudents: [users.s.id],
      host: users.a.id,
      meetingId: `${prefix}meeting`,
    } as never,
    overrideAccess: true,
  })
  webinarId = w.id as number
})

afterAll(async () => {
  await payload.delete({ collection: 'webinars', id: webinarId, overrideAccess: true })
  for (const u of Object.values(users)) {
    await payload.delete({ collection: 'users', id: u.id, overrideAccess: true })
  }
})

const findAs = (user: unknown, where: Record<string, unknown>) =>
  payload
    .find({ collection: 'webinars', where, user: user as never, overrideAccess: false })
    .then((r) => r.docs.map((d) => d.id))
    .catch(() => 'rejected' as const)

describe('staff-only field filters', () => {
  const probes = () => [
    { meetingId: { like: `${prefix}meet` } },
    { selectedStudents: { in: [users.s.id] } },
    { removedStudents: { exists: false } },
  ]

  it('another approved teacher cannot filter on them', async () => {
    for (const where of probes()) {
      const res = await findAs(users.b, { and: [{ id: { equals: webinarId } }, where] })
      expect(res === 'rejected' || (Array.isArray(res) && res.length === 0)).toBe(true)
    }
  })

  it('the host cannot use them as a filter either, but still reads them on the doc', async () => {
    const res = await findAs(users.a, { meetingId: { like: `${prefix}meet` } })
    expect(res === 'rejected' || (Array.isArray(res) && res.length === 0)).toBe(true)
    const doc = await payload.findByID({
      collection: 'webinars',
      id: webinarId,
      user: users.a,
      overrideAccess: false,
    })
    expect(doc.meetingId).toBe(`${prefix}meeting`)
  })

  it('admins can filter on them', async () => {
    const res = await findAs(users.admin, { meetingId: { like: `${prefix}meet` } })
    expect(res).toEqual([webinarId])
  })
})
