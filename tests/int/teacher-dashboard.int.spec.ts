import { getPayload, handleEndpoints, Payload } from 'payload'
import config from '@/payload.config'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// Task 5: the people picker endpoint used by the teacher dashboard.

const prefix = `t5_${Date.now()}_`
let payload: Payload
const created: number[] = []

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any

const call = (path: string, token?: string) =>
  handleEndpoints({
    config,
    request: new Request(`http://localhost:3000/api${path}`, {
      headers: token ? { Authorization: `JWT ${token}` } : {},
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

describe('GET /api/directory/users', () => {
  let teacher: Awaited<ReturnType<typeof makeUser>>
  let pending: Awaited<ReturnType<typeof makeUser>>
  let student: Awaited<ReturnType<typeof makeUser>>

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    teacher = await makeUser('Dir Teacher', { role: 'teacher', teacherStatus: 'approved' })
    pending = await makeUser('Dir Pending', { teacherStatus: 'pending' })
    student = await makeUser('Dir Student', {})
  })

  afterAll(async () => {
    for (const id of created) {
      await payload.delete({ collection: 'users', id, overrideAccess: true }).catch(() => {})
    }
  })

  it('needs a login and an approved teacher', async () => {
    expect((await call('/directory/users')).status).toBe(401)
    expect((await call('/directory/users', student.token)).status).toBe(403)
    expect((await call('/directory/users', pending.token)).status).toBe(403)
  })

  it('finds students by name and returns only public fields', async () => {
    const res = await call(`/directory/users?kind=student&q=${prefix}`, teacher.token)
    expect(res.status).toBe(200)
    const body: Json = await res.json()
    const ids = body.docs.map((d: Json) => d.id)
    expect(ids).toContain(student.user.id)
    expect(ids).toContain(pending.user.id) // a pending teacher is still a student
    expect(ids).not.toContain(teacher.user.id)
    for (const d of body.docs)
      expect(Object.keys(d).sort()).toEqual(['id', 'kind', 'name', 'username'])
  })

  it('lists only approved teachers for co-hosts', async () => {
    const body: Json = await (
      await call(`/directory/users?kind=teacher&q=${prefix}`, teacher.token)
    ).json()
    expect(body.docs.map((d: Json) => d.id)).toEqual([teacher.user.id])
  })

  it('resolves names for ids and ignores junk', async () => {
    const body: Json = await (
      await call(`/directory/users?ids=${student.user.id},abc,-1`, teacher.token)
    ).json()
    expect(body.docs).toEqual([
      {
        id: student.user.id,
        name: 'Dir Student',
        username: student.user.username,
        kind: 'student',
      },
    ])
  })
})
