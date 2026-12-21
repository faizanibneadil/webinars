import { getPayload, Payload } from 'payload'
import config from '@/payload.config'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const prefix = `auth_${Date.now()}_`
let payload: Payload
const created: number[] = []

describe('Frontend sign-up rules', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
  })

  afterAll(async () => {
    for (const id of created) {
      await payload.delete({ collection: 'users', id, overrideAccess: true }).catch(() => {})
    }
  })

  it('teacher sign-up becomes a student with a pending request', async () => {
    const user = await payload.create({
      collection: 'users',
      data: {
        username: prefix + 'teach',
        password: 'password123',
        name: 'T',
        role: 'teacher',
        teacherStatus: 'pending',
      } as never,
    })
    created.push(user.id)
    expect(user.role).toBe('student')
    expect(user.teacherStatus).toBe('pending')
  })

  it('rejects usernames with spaces or symbols on public sign-up', async () => {
    await expect(
      payload.create({
        collection: 'users',
        data: { username: 'bad name!', password: 'password123' } as never,
      }),
    ).rejects.toThrow()
  })

  it('accepts and lowercases a valid username', async () => {
    const user = await payload.create({
      collection: 'users',
      data: { username: (prefix + 'Student').toUpperCase(), password: 'password123' } as never,
    })
    created.push(user.id)
    expect(user.username).toBe((prefix + 'student').toLowerCase())
  })
})
