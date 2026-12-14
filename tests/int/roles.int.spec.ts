import { getPayload, Payload } from 'payload'
import config from '@/payload.config'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let payload: Payload
const prefix = `roles_${Date.now()}_`
const created: number[] = []

const signUp = async (name: string, data: Record<string, unknown> = {}) => {
  const doc = await payload.create({
    collection: 'users',
    // No `user` + overrideAccess false = an anonymous public sign-up
    data: { username: prefix + name, password: 'secret123', ...data } as any,
    overrideAccess: false,
  })
  created.push(doc.id)
  return doc
}

describe('user roles + teacher approval', () => {
  let admin: any

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    admin = await payload.create({
      collection: 'users',
      data: { username: prefix + 'admin', password: 'secret123', role: 'admin', teacherStatus: 'none' },
      overrideAccess: true,
      context: { allowRoleChange: true },
    })
    created.push(admin.id)
  })

  afterAll(async () => {
    await payload.delete({ collection: 'users', where: { id: { in: created } }, overrideAccess: true })
  })

  it('student sign-up is a student right away', async () => {
    const u = await signUp('student')
    expect(u.role).toBe('student')
    expect(u.teacherStatus).toBe('none')
  })

  it('cannot sign up as admin or approved teacher', async () => {
    const u = await signUp('hacker', { role: 'admin', teacherStatus: 'approved' })
    expect(u.role).toBe('student')
    expect(u.teacherStatus).toBe('none')
  })

  it('teacher sign-up becomes pending, admin approves, then rejects', async () => {
    const u = await signUp('teacher', { teacherStatus: 'pending' })
    expect(u.role).toBe('student')
    expect(u.teacherStatus).toBe('pending')

    const approved = await payload.update({
      collection: 'users',
      id: u.id,
      data: { teacherStatus: 'approved' },
      user: admin,
      overrideAccess: false,
    })
    expect(approved.role).toBe('teacher')

    const rejected = await payload.update({
      collection: 'users',
      id: u.id,
      data: { teacherStatus: 'rejected' },
      user: admin,
      overrideAccess: false,
    })
    expect(rejected.role).toBe('student')
  })

  it('student can request teacher but not approve themselves', async () => {
    const u = await signUp('upgrade')
    const requested = await payload.update({
      collection: 'users',
      id: u.id,
      data: { teacherStatus: 'pending' },
      user: u,
      overrideAccess: false,
    })
    expect(requested.teacherStatus).toBe('pending')

    const self = await payload.update({
      collection: 'users',
      id: u.id,
      data: { teacherStatus: 'approved', role: 'teacher' },
      user: requested,
      overrideAccess: false,
    })
    expect(self.teacherStatus).toBe('pending')
    expect(self.role).toBe('student')
  })

  it('users only read themselves; media is not public', async () => {
    const u = await signUp('reader')
    const users = await payload.find({ collection: 'users', user: u, overrideAccess: false })
    expect(users.docs.map((d) => d.id)).toEqual([u.id])

    // Anonymous visitors cannot list media at all
    await expect(payload.find({ collection: 'media', overrideAccess: false })).rejects.toThrow()
    // Students only see their own uploads (none here)
    const media = await payload.find({ collection: 'media', user: u, overrideAccess: false })
    expect(media.totalDocs).toBe(0)
  })
})
