import { getPayload, Payload, type PayloadRequest } from 'payload'
import config from '@/payload.config'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { canAccessWebinar } from '@/utilities/canAccessWebinar'
import { canManageWebinar } from '@/utilities/canManageWebinar'
import { enforceD1Limits } from '../helpers/d1Limits'

let payload: Payload
const prefix = `web_${Date.now()}_`
const users: number[] = []
const cleanup: { collection: any; id: number }[] = []

const makeUser = async (name: string, role: 'admin' | 'teacher' | 'student') => {
  const doc = await payload.create({
    collection: 'users',
    data: {
      username: prefix + name,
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

const as = (user: any) => ({ user, overrideAccess: false as const })

const track = <T extends { id: number }>(collection: string, doc: T): T => {
  cleanup.push({ collection, id: doc.id })
  return doc
}

const ids = (res: { docs: { id: number }[] }) => res.docs.map((d) => d.id).sort()

const canAccess = async (webinarId: number, user: any) =>
  canAccessWebinar(await createLocalReq({ user }, payload), webinarId, user)

// Minimal request for calling the access helpers like an API route would
const createLocalReq = async (opts: { user: any }, p: Payload) =>
  ({ payload: p, user: opts.user, context: {} }) as unknown as PayloadRequest

const textFile = (name: string) => ({
  data: Buffer.from('rec'),
  mimetype: 'text/plain',
  name: `${prefix}${name}.txt`,
  size: 3,
})

describe('courses, webinars, enrollments, attendance', () => {
  let admin: any, teacher: any, teacher2: any, outsider: any
  let s1: any, s2: any, s3: any

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    enforceD1Limits(payload)
    admin = await makeUser('admin', 'admin')
    teacher = await makeUser('teacher', 'teacher')
    teacher2 = await makeUser('teacher2', 'teacher')
    outsider = await makeUser('outsider', 'teacher')
    s1 = await makeUser('s1', 'student')
    s2 = await makeUser('s2', 'student')
    s3 = await makeUser('s3', 'student')
  })

  afterAll(async () => {
    for (const { collection, id } of cleanup.reverse()) {
      await payload.delete({ collection, id, overrideAccess: true }).catch(() => {})
    }
    await payload.delete({
      collection: 'users',
      where: { id: { in: users } },
      overrideAccess: true,
    })
  })

  const webinar = (data: Record<string, unknown>, user = teacher) =>
    payload
      .create({
        collection: 'webinars',
        data: {
          title: 'Class',
          startTime: new Date().toISOString(),
          status: 'scheduled',
          ...data,
        } as any,
        ...as(user),
      })
      .then((d) => track('webinars', d))

  it('students cannot create courses or webinars; teacher becomes host', async () => {
    await expect(
      payload.create({ collection: 'courses', data: { title: 'x' } as any, ...as(s1) }),
    ).rejects.toThrow()
    await expect(webinar({}, s1)).rejects.toThrow()

    const w = await webinar({ host: teacher2.id })
    expect(w.host).toMatchObject({ id: teacher.id })
    expect(w.accessMode).toBe('all')
    expect(w.meetingId ?? null).toBeNull()
  })

  it('co-hosts must be approved teachers', async () => {
    await expect(webinar({ coHosts: [s1.id] })).rejects.toThrow()
    const w = await webinar({ coHosts: [teacher2.id] })
    expect(
      await canManageWebinar(await createLocalReq({ user: teacher2 }, payload), w.id, teacher2),
    ).toBe(true)
    expect(
      await canManageWebinar(await createLocalReq({ user: outsider }, payload), w.id, outsider),
    ).toBe(false)
  })

  it('meetingId cannot be set by teachers, only by server code', async () => {
    const w = await webinar({ meetingId: 'hacked' })
    expect(w.meetingId ?? null).toBeNull()
    const updated = await payload.update({
      collection: 'webinars',
      id: w.id,
      data: { meetingId: 'm-123' },
      overrideAccess: true,
    })
    expect(updated.meetingId).toBe('m-123')
  })

  it('access mode "all": every student, but never drafts', async () => {
    const open = await webinar({ accessMode: 'all' })
    const draft = await webinar({ accessMode: 'all', status: 'draft' })
    expect(await canAccess(open.id, s1)).toBe(true)
    expect(await canAccess(draft.id, s1)).toBe(false)
    expect(await canAccess(draft.id, teacher)).toBe(true)
    const seen = ids(
      await payload.find({
        collection: 'webinars',
        where: { id: { in: [open.id, draft.id] } },
        ...as(s1),
      }),
    )
    expect(seen).toEqual([open.id])
  })

  it('access mode "selected": only picked students', async () => {
    const w = await webinar({ accessMode: 'selected', selectedStudents: [s1.id] })
    expect(await canAccess(w.id, s1)).toBe(true)
    expect(await canAccess(w.id, s2)).toBe(false)
    const forS2 = await payload.find({
      collection: 'webinars',
      where: { id: { equals: w.id } },
      ...as(s2),
    })
    expect(forS2.totalDocs).toBe(0)
  })

  it('access mode "enrollment": request, approve, then access', async () => {
    const w = await webinar({ accessMode: 'enrollment' })
    // Visible (to ask to join) but not joinable yet
    const visible = await payload.find({
      collection: 'webinars',
      where: { id: { equals: w.id } },
      ...as(s2),
    })
    expect(visible.totalDocs).toBe(1)
    expect(await canAccess(w.id, s2)).toBe(false)

    // Student tries to self-approve: forced to pending and to themselves
    const e = track(
      'enrollments',
      await payload.create({
        collection: 'enrollments',
        data: { webinar: w.id, status: 'approved', student: s3.id } as any,
        ...as(s2),
      }),
    )
    expect(e.status).toBe('pending')
    expect(e.student).toMatchObject({ id: s2.id })

    // No duplicates
    await expect(
      payload.create({ collection: 'enrollments', data: { webinar: w.id } as any, ...as(s2) }),
    ).rejects.toThrow()

    // Student cannot approve; another teacher cannot see/approve it
    await expect(
      payload.update({
        collection: 'enrollments',
        id: e.id,
        data: { status: 'approved' },
        ...as(s2),
      }),
    ).rejects.toThrow()
    await expect(
      payload.update({
        collection: 'enrollments',
        id: e.id,
        data: { status: 'approved' },
        ...as(outsider),
      }),
    ).rejects.toThrow()

    // Host sees it and approves
    const hostList = await payload.find({
      collection: 'enrollments',
      where: { id: { equals: e.id } },
      ...as(teacher),
    })
    expect(hostList.totalDocs).toBe(1)
    await payload.update({
      collection: 'enrollments',
      id: e.id,
      data: { status: 'approved' },
      ...as(teacher),
    })
    expect(await canAccess(w.id, s2)).toBe(true)
    expect(await canAccess(w.id, s3)).toBe(false)
  })

  it('cannot enroll into something that is not open for enrollment', async () => {
    const w = await webinar({ accessMode: 'selected', selectedStudents: [s1.id] })
    await expect(
      payload.create({ collection: 'enrollments', data: { webinar: w.id } as any, ...as(s2) }),
    ).rejects.toThrow()
  })

  it('course access grants access to its classes', async () => {
    const course = track(
      'courses',
      await payload.create({
        collection: 'courses',
        data: { title: 'Course', accessMode: 'enrollment', coHosts: [teacher2.id] } as any,
        ...as(teacher),
      }),
    )
    expect(course.teacher).toMatchObject({ id: teacher.id })

    // Outsider teacher cannot add classes to someone else's course
    await expect(webinar({ course: course.id }, outsider)).rejects.toThrow()

    const cls = await webinar({ course: course.id })
    expect(cls.accessMode).toBe('course')
    // Course co-host can manage the class
    expect(
      await canManageWebinar(await createLocalReq({ user: teacher2 }, payload), cls.id, teacher2),
    ).toBe(true)

    expect(await canAccess(cls.id, s1)).toBe(false)
    const e = track(
      'enrollments',
      await payload.create({
        collection: 'enrollments',
        data: { course: course.id } as any,
        ...as(s1),
      }),
    )
    // Course co-host approves
    await payload.update({
      collection: 'enrollments',
      id: e.id,
      data: { status: 'approved' },
      ...as(teacher2),
    })
    expect(await canAccess(cls.id, s1)).toBe(true)
    expect(await canAccess(cls.id, s2)).toBe(false)

    // "Same as the course" without a course is invalid
    await expect(webinar({ accessMode: 'course' })).rejects.toThrow()
  })

  it('recordings: only shown to students with access when "Show to students" is on', async () => {
    const w = await webinar({ accessMode: 'selected', selectedStudents: [s1.id] })
    const rec = track(
      'media',
      await payload.create({
        collection: 'media',
        data: { alt: 'rec', webinar: w.id, isPublic: true } as any,
        file: textFile('rec'),
        ...as(teacher),
      }),
    )
    expect(rec.isPublic).toBe(false)
    const find = (user: any) =>
      payload.find({ collection: 'media', where: { id: { equals: rec.id } }, ...as(user) })

    expect((await find(s1)).totalDocs).toBe(0)
    expect((await find(teacher)).totalDocs).toBe(1)

    await payload.update({
      collection: 'media',
      id: rec.id,
      data: { showToStudents: true },
      ...as(teacher),
    })
    expect((await find(s1)).totalDocs).toBe(1)
    expect((await find(s2)).totalDocs).toBe(0)
    expect((await find(outsider)).totalDocs).toBe(0)

    // A teacher cannot link their file to someone else's webinar
    await expect(
      payload.create({
        collection: 'media',
        data: { alt: 'x', webinar: w.id } as any,
        file: textFile('x'),
        ...as(outsider),
      }),
    ).rejects.toThrow()
  })

  it('public images (thumbnails) are readable by anyone', async () => {
    const img = track(
      'media',
      await payload.create({
        collection: 'media',
        data: { alt: 'thumb', isPublic: true } as any,
        file: textFile('thumb'),
        ...as(teacher),
      }),
    )
    const anon = await payload.find({
      collection: 'media',
      where: { id: { equals: img.id } },
      overrideAccess: false,
    })
    expect(anon.totalDocs).toBe(1)
  })

  it('attendance: written by server, read by the student and the host', async () => {
    const w = await webinar({ accessMode: 'all', features: { attendance: true } })
    await expect(
      payload.create({
        collection: 'attendance',
        data: { student: s1.id, webinar: w.id, joinedAt: new Date().toISOString() } as any,
        ...as(s1),
      }),
    ).rejects.toThrow()
    const a = track(
      'attendance',
      await payload.create({
        collection: 'attendance',
        data: { student: s1.id, webinar: w.id, joinedAt: new Date().toISOString() } as any,
        overrideAccess: true,
      }),
    )
    const find = (user: any) =>
      payload.find({ collection: 'attendance', where: { id: { equals: a.id } }, ...as(user) })
    expect((await find(s1)).totalDocs).toBe(1)
    expect((await find(teacher)).totalDocs).toBe(1)
    expect((await find(s2)).totalDocs).toBe(0)
    expect((await find(outsider)).totalDocs).toBe(0)

    // Attendance not tracked for the class: join rows exist (recording access) but stay hidden
    const off = await webinar({ accessMode: 'all' })
    const hidden = track(
      'attendance',
      await payload.create({
        collection: 'attendance',
        data: { student: s1.id, webinar: off.id, joinedAt: new Date().toISOString() } as any,
        overrideAccess: true,
      }),
    )
    const findOff = (user: any) =>
      payload.find({ collection: 'attendance', where: { id: { equals: hidden.id } }, ...as(user) })
    expect((await findOff(s1)).totalDocs).toBe(0)
    expect((await findOff(teacher)).totalDocs).toBe(0)
  })
})
