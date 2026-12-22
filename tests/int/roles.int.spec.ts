import { getPayload, Payload } from 'payload'
import config from '@/payload.config'
import { enforceD1Limits } from '../helpers/d1Limits'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { trashAs } from '../helpers/trash'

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
    enforceD1Limits(payload)
    admin = await payload.create({
      collection: 'users',
      data: {
        username: prefix + 'admin',
        password: 'secret123',
        role: 'admin',
        teacherStatus: 'none',
      },
      overrideAccess: true,
      context: { allowRoleChange: true },
    })
    created.push(admin.id)
  })

  afterAll(async () => {
    await payload.delete({
      collection: 'users',
      where: { id: { in: created } },
      overrideAccess: true,
    })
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

    // Anonymous visitors only see files marked as public images (thumbnails)
    const anon = await payload.find({ collection: 'media', overrideAccess: false, limit: 0 })
    expect(anon.docs.every((d) => d.isPublic === true)).toBe(true)
    // Students only see their own uploads (none here)
    const media = await payload.find({ collection: 'media', user: u, overrideAccess: false })
    expect(media.totalDocs).toBe(0)
  })

  it('rejected user cannot ask again until an admin resets the status', async () => {
    const u = await signUp('rejected', { teacherStatus: 'pending' })
    const rejected = await payload.update({
      collection: 'users',
      id: u.id,
      data: { teacherStatus: 'rejected' },
      user: admin,
      overrideAccess: false,
    })
    const again = await payload.update({
      collection: 'users',
      id: u.id,
      data: { teacherStatus: 'pending' },
      user: rejected,
      overrideAccess: false,
    })
    expect(again.teacherStatus).toBe('rejected')

    const reset = await payload.update({
      collection: 'users',
      id: u.id,
      data: { teacherStatus: 'none' },
      user: admin,
      overrideAccess: false,
    })
    expect(reset.teacherStatus).toBe('none')
    expect(reset.role).toBe('student')
    const requested = await payload.update({
      collection: 'users',
      id: u.id,
      data: { teacherStatus: 'pending' },
      user: reset,
      overrideAccess: false,
    })
    expect(requested.teacherStatus).toBe('pending')
  })

  it('rejected teacher keeps reading own media but cannot upload new files', async () => {
    const t = await signUp('mediateacher', { teacherStatus: 'pending' })
    const teacher = await payload.update({
      collection: 'users',
      id: t.id,
      data: { teacherStatus: 'approved' },
      user: admin,
      overrideAccess: false,
    })
    const file = {
      data: Buffer.from('hello'),
      mimetype: 'text/plain',
      name: `${prefix}a.txt`,
      size: 5,
    }
    const media = await payload.create({
      collection: 'media',
      data: { alt: 'a' },
      file,
      user: teacher,
      overrideAccess: false,
    })

    const rejected = await payload.update({
      collection: 'users',
      id: t.id,
      data: { teacherStatus: 'rejected' },
      user: admin,
      overrideAccess: false,
    })
    expect(rejected.role).toBe('student')

    const own = await payload.find({ collection: 'media', user: rejected, overrideAccess: false })
    expect(own.docs.map((d) => d.id)).toEqual([media.id])

    await expect(
      payload.create({
        collection: 'media',
        data: { alt: 'b' },
        file: { ...file, name: `${prefix}b.txt` },
        user: rejected,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await payload.delete({ collection: 'media', id: media.id, overrideAccess: true })
  })

  describe('last admin guard', () => {
    let otherAdmins: number[] = []

    beforeAll(async () => {
      // Make our test admin the only admin for these tests; restored afterwards
      const others = await payload.find({
        collection: 'users',
        where: { and: [{ role: { equals: 'admin' } }, { id: { not_equals: admin.id } }] },
        limit: 0,
        overrideAccess: true,
      })
      otherAdmins = others.docs.map((d) => d.id)
      for (const id of otherAdmins) {
        await payload.update({
          collection: 'users',
          id,
          data: { role: 'student' },
          overrideAccess: true,
          context: { allowRoleChange: true },
        })
      }
    })

    afterAll(async () => {
      for (const id of otherAdmins) {
        await payload.update({
          collection: 'users',
          id,
          data: { role: 'admin' },
          overrideAccess: true,
          context: { allowRoleChange: true },
        })
      }
    })

    it('the last admin cannot demote or delete themselves', async () => {
      await expect(
        payload.update({
          collection: 'users',
          id: admin.id,
          data: { role: 'student' },
          user: admin,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
      await expect(
        trashAs(payload, admin, 'users', admin.id),
      ).rejects.toThrow('At least one admin')
      const still = await payload.findByID({
        collection: 'users',
        id: admin.id,
        overrideAccess: true,
      })
      expect(still.role).toBe('admin')
    })

    it('an admin can be demoted when another admin exists', async () => {
      const second = await payload.create({
        collection: 'users',
        data: {
          username: prefix + 'admin2',
          password: 'secret123',
          role: 'admin',
          teacherStatus: 'none',
        },
        user: admin,
        overrideAccess: false,
      })
      created.push(second.id)
      expect(second.role).toBe('admin')
      const demoted = await payload.update({
        collection: 'users',
        id: second.id,
        data: { role: 'student' },
        user: admin,
        overrideAccess: false,
      })
      expect(demoted.role).toBe('student')
    })
  })
})
