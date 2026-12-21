import { getPayload, handleEndpoints, Payload } from 'payload'
import config from '@/payload.config'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { homePathFor } from '@/utilities/homePathFor'

// The admin area (/manage) approves teachers through PATCH /api/users/:id.

const prefix = `t8_${Date.now()}_`
let payload: Payload
const created: number[] = []

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any

const patch = (path: string, body: unknown, token: string) =>
  handleEndpoints({
    config,
    request: new Request(`http://localhost:3000/api${path}`, {
      method: 'PATCH',
      headers: { Authorization: `JWT ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  })

const makeUser = async (name: string, data: Record<string, unknown>) => {
  const user = await payload.create({
    collection: 'users',
    data: {
      username: prefix + name.toLowerCase().replace(' ', '.'),
      password: 'password123',
      name,
      ...data,
    } as never,
    overrideAccess: true,
    context: { allowRoleChange: true },
  })
  created.push(user.id)
  const { token } = await payload.login({
    collection: 'users',
    data: { username: user.username!, password: 'password123' },
  })
  return { user, token: token! }
}

const read = (id: number) =>
  payload.findByID({ collection: 'users', id, depth: 0, overrideAccess: true })

describe('admin teacher approvals', () => {
  let admin: Awaited<ReturnType<typeof makeUser>>
  let applicant: Awaited<ReturnType<typeof makeUser>>

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    admin = await makeUser('Boss Admin', { role: 'admin' })
    applicant = await makeUser('Wants Teach', { teacherStatus: 'pending' })
  })

  afterAll(async () => {
    if (created.length)
      await payload.delete({
        collection: 'users',
        where: { id: { in: created } },
        overrideAccess: true,
      })
  })

  it('sends admins to /manage after login', () => {
    expect(homePathFor({ role: 'admin' })).toBe('/manage')
    expect(homePathFor({ role: 'teacher' })).toBe('/teacher')
    expect(homePathFor({ role: 'student' })).toBe('/student')
  })

  it('a pending person cannot approve themselves', async () => {
    const res = await patch(
      `/users/${applicant.user.id}`,
      { teacherStatus: 'approved' },
      applicant.token,
    )
    expect(res.status).toBe(200)
    const u = await read(applicant.user.id)
    expect(u.role).toBe('student')
    expect(u.teacherStatus).toBe('pending')
  })

  it('approve -> teacher, remove access -> rejected student, reset -> can ask again', async () => {
    const id = applicant.user.id
    let res = await patch(`/users/${id}`, { teacherStatus: 'approved' }, admin.token)
    expect(res.status).toBe(200)
    let u = await read(id)
    expect([u.role, u.teacherStatus]).toEqual(['teacher', 'approved'])

    res = await patch(`/users/${id}`, { teacherStatus: 'rejected' }, admin.token)
    expect(res.status).toBe(200)
    u = await read(id)
    expect([u.role, u.teacherStatus]).toEqual(['student', 'rejected'])

    // A rejected student cannot ask again by themselves
    await patch(`/users/${id}`, { teacherStatus: 'pending' }, applicant.token)
    expect((await read(id)).teacherStatus).toBe('rejected')

    res = await patch(`/users/${id}`, { teacherStatus: 'none' }, admin.token)
    expect(res.status).toBe(200)
    u = await read(id)
    expect([u.role, u.teacherStatus]).toEqual(['student', 'none'])

    await patch(`/users/${id}`, { teacherStatus: 'pending' }, applicant.token)
    expect((await read(id)).teacherStatus).toBe('pending')
  })

  it('a non-admin cannot change another user', async () => {
    const other = await makeUser('Other Student', { teacherStatus: 'pending' })
    const res = await patch(
      `/users/${other.user.id}`,
      { teacherStatus: 'approved' },
      applicant.token,
    )
    const body: Json = await res.json()
    expect(res.status).toBeGreaterThanOrEqual(400)
    expect(body.errors).toBeTruthy()
    expect((await read(other.user.id)).role).toBe('student')
  })
})
