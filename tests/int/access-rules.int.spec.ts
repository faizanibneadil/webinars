import { getPayload, Payload, type PayloadRequest } from 'payload'
import config from '@/payload.config'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { canAccessWebinar } from '@/utilities/canAccessWebinar'
import { canManageCourse } from '@/utilities/canManageCourse'
import { canManageWebinar } from '@/utilities/canManageWebinar'
import { d1Stats, enforceD1Limits } from '../helpers/d1Limits'
import { destroyAs, trashAs } from '../helpers/trash'

// Access rules under pressure (D1 limits, demoted teachers,
// course delete, staff-only fields, recordings never public).

let payload: Payload
const prefix = `qa2_${Date.now()}_`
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
const localReq = (user: any) => ({ payload, user, context: {} }) as unknown as PayloadRequest
const textFile = (name: string) => ({
  data: Buffer.from('rec'),
  mimetype: 'text/plain',
  name: `${prefix}${name}.txt`,
  size: 3,
})

describe('access rules', () => {
  let admin: any, teacher: any, coHost: any, s1: any, s2: any

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    enforceD1Limits(payload)
    admin = await makeUser('admin', 'admin')
    teacher = await makeUser('teacher', 'teacher')
    coHost = await makeUser('cohost', 'teacher')
    s1 = await makeUser('s1', 'student')
    s2 = await makeUser('s2', 'student')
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
  }, 300_000)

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

  it('access queries stay under D1 100 bound parameters with lots of data', async () => {
    // Many students picked, many open webinars and courses, many enrollments
    const many: number[] = []
    for (let i = 0; i < 110; i++) many.push((await makeUser(`bulk${i}`, 'student')).id)
    const picked = await webinar({ accessMode: 'selected', selectedStudents: [...many, s1.id] })
    expect((picked.selectedStudents as any[]).length).toBe(111)

    const course = track(
      'courses',
      await payload.create({
        collection: 'courses',
        data: { title: 'Big', accessMode: 'all' } as any,
        ...as(teacher),
      }),
    )
    for (let i = 0; i < 120; i++) {
      const w = await webinar({
        title: `open ${i}`,
        accessMode: i % 2 ? 'all' : 'course',
        course: i % 2 ? undefined : course.id,
      })
      if (i < 105) {
        await payload
          .create({
            collection: 'attendance',
            data: { student: s1.id, webinar: w.id, joinedAt: new Date().toISOString() } as any,
            overrideAccess: true,
          })
          .then((d) => track('attendance', d))
      }
    }
    for (let i = 0; i < 105; i++) {
      const w = await webinar({ title: `enroll ${i}`, accessMode: 'enrollment' })
      await payload
        .create({
          collection: 'enrollments',
          data: { student: s1.id, webinar: w.id, status: 'approved' } as any,
          overrideAccess: true,
        })
        .then((d) => track('enrollments', d))
    }
    const rec = track(
      'media',
      await payload.create({
        collection: 'media',
        data: { alt: 'rec', webinar: picked.id, showToStudents: true } as any,
        file: textFile('bulk-rec'),
        ...as(teacher),
      }),
    )

    d1Stats.maxParams = 0
    for (const user of [s1, teacher]) {
      await payload.find({ collection: 'media', limit: 5, ...as(user) })
      await payload.find({ collection: 'webinars', limit: 5, ...as(user) })
      await payload.find({ collection: 'courses', limit: 5, ...as(user) })
      await payload.find({ collection: 'enrollments', limit: 5, ...as(user) })
      await payload.find({ collection: 'attendance', limit: 5, ...as(user) })
    }
    const seen = await payload.find({
      collection: 'media',
      where: { id: { equals: rec.id } },
      ...as(s1),
    })
    expect(seen.totalDocs).toBe(1)
    expect(await canAccessWebinar(localReq(s1), picked.id, s1)).toBe(true)
    expect(d1Stats.maxParams).toBeLessThanOrEqual(100)
  }, 300_000)

  it('a demoted teacher loses staff rights everywhere', async () => {
    const exTeacher = await makeUser('ex', 'teacher')
    const course = track(
      'courses',
      await payload.create({
        collection: 'courses',
        data: { title: 'Demote', accessMode: 'enrollment', coHosts: [exTeacher.id] } as any,
        ...as(teacher),
      }),
    )
    const w = await webinar({ accessMode: 'enrollment', coHosts: [exTeacher.id] })
    const rec = track(
      'media',
      await payload.create({
        collection: 'media',
        data: { alt: 'rec', webinar: w.id } as any,
        file: textFile('demote-rec'),
        ...as(teacher),
      }),
    )
    const enr = track(
      'enrollments',
      await payload.create({
        collection: 'enrollments',
        data: { webinar: w.id } as any,
        ...as(s2),
      }),
    )
    expect(await canManageWebinar(localReq(exTeacher), w.id, exTeacher)).toBe(true)

    // Admin turns the teacher back into a student; the old user object is now stale
    const demoted = await payload.update({
      collection: 'users',
      id: exTeacher.id,
      data: { role: 'student', teacherStatus: 'rejected' } as any,
      overrideAccess: true,
      context: { allowRoleChange: true },
    })

    expect(await canManageWebinar(localReq(exTeacher), w.id, exTeacher)).toBe(false)
    expect(await canManageCourse(localReq(exTeacher), course.id, exTeacher)).toBe(false)
    // As a student of an enrollment-mode webinar without enrollment: no access either
    expect(await canAccessWebinar(localReq(exTeacher), w.id, exTeacher)).toBe(false)

    // Cannot show/hide or unlink the recording any more
    await expect(
      payload.update({
        collection: 'media',
        id: rec.id,
        data: { showToStudents: true },
        ...as(demoted),
      }),
    ).rejects.toThrow()
    // Cannot see the recording, the enrollment requests or approve them
    const media = await payload.find({
      collection: 'media',
      where: { id: { equals: rec.id } },
      ...as(demoted),
    })
    expect(media.totalDocs).toBe(0)
    const enrollments = await payload.find({
      collection: 'enrollments',
      where: { id: { equals: enr.id } },
      ...as(demoted),
    })
    expect(enrollments.totalDocs).toBe(0)
  })

  it('a course with classes cannot be deleted; its enrollments go with it', async () => {
    const course = track(
      'courses',
      await payload.create({
        collection: 'courses',
        data: { title: 'Has classes', accessMode: 'enrollment' } as any,
        ...as(teacher),
      }),
    )
    const cls = await webinar({ course: course.id })
    const enr = await payload.create({
      collection: 'enrollments',
      data: { course: course.id } as any,
      ...as(s1),
    })

    await expect(trashAs(payload, teacher, 'courses', course.id)).rejects.toThrow(
      /still has 1 class/,
    )
    await expect(trashAs(payload, admin, 'courses', course.id)).rejects.toThrow()
    const stillThere = await payload.findByID({
      collection: 'webinars',
      id: cls.id,
      overrideAccess: true,
    })
    expect(stillThere.accessMode).toBe('course')

    await trashAs(payload, teacher, 'webinars', cls.id)
    await trashAs(payload, teacher, 'courses', course.id)
    await destroyAs(payload, admin, 'webinars', cls.id)
    await destroyAs(payload, admin, 'courses', course.id)
    const left = await payload.count({
      collection: 'enrollments',
      where: { id: { equals: enr.id } },
      overrideAccess: true,
    })
    expect(left.totalDocs).toBe(0)
  })

  it('permanently deleting a webinar keeps its recordings (unlinked, private) and removes its data', async () => {
    const w = await webinar({ accessMode: 'enrollment' })
    const rec = track(
      'media',
      await payload.create({
        collection: 'media',
        data: { alt: 'rec', webinar: w.id } as any,
        file: textFile('del-rec'),
        ...as(teacher),
      }),
    )
    const enr = await payload.create({
      collection: 'enrollments',
      data: { webinar: w.id } as any,
      ...as(s1),
    })
    const att = await payload.create({
      collection: 'attendance',
      data: { student: s1.id, webinar: w.id, joinedAt: new Date().toISOString() } as any,
      overrideAccess: true,
    })
    await trashAs(payload, teacher, 'webinars', w.id)
    await destroyAs(payload, admin, 'webinars', w.id)
    const media = await payload.findByID({
      collection: 'media',
      id: rec.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(media.webinar ?? null).toBeNull()
    expect(media.isPublic).toBe(false)
    const count = async (collection: 'enrollments' | 'attendance', id: number) =>
      (await payload.count({ collection, where: { id: { equals: id } }, overrideAccess: true }))
        .totalDocs
    expect(await count('enrollments', enr.id)).toBe(0)
    expect(await count('attendance', att.id)).toBe(0)
  })

  it('students cannot see selected students or the meeting id', async () => {
    const w = await webinar({
      accessMode: 'selected',
      selectedStudents: [s1.id, s2.id],
      coHosts: [coHost.id],
    })
    await payload.update({
      collection: 'webinars',
      id: w.id,
      data: { meetingId: 'meet-1' },
      overrideAccess: true,
    })
    const course = track(
      'courses',
      await payload.create({
        collection: 'courses',
        data: { title: 'Picked', accessMode: 'selected', selectedStudents: [s1.id, s2.id] } as any,
        ...as(teacher),
      }),
    )

    const asStudent = await payload.findByID({
      collection: 'webinars',
      id: w.id,
      depth: 0,
      ...as(s1),
    })
    expect(asStudent.title).toBe('Class')
    expect(asStudent.selectedStudents).toBeUndefined()
    expect(asStudent.meetingId).toBeUndefined()
    const courseAsStudent = await payload.findByID({
      collection: 'courses',
      id: course.id,
      depth: 0,
      ...as(s1),
    })
    expect(courseAsStudent.selectedStudents).toBeUndefined()

    for (const staff of [teacher, coHost, admin]) {
      const doc = await payload.findByID({
        collection: 'webinars',
        id: w.id,
        depth: 0,
        ...as(staff),
      })
      expect(doc.meetingId).toBe('meet-1')
      expect(doc.selectedStudents).toEqual([s1.id, s2.id])
    }
    const courseAsTeacher = await payload.findByID({
      collection: 'courses',
      id: course.id,
      depth: 0,
      ...as(teacher),
    })
    expect(courseAsTeacher.selectedStudents).toEqual([s1.id, s2.id])

    // Access still works for the picked student (rule reads the field server side)
    expect(await canAccessWebinar(localReq(s1), w.id, s1)).toBe(true)

    // A co-host editing the webinar keeps the picked students
    await payload.update({
      collection: 'webinars',
      id: w.id,
      data: { title: 'Renamed' },
      ...as(coHost),
    })
    const after = await payload.findByID({
      collection: 'webinars',
      id: w.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(after.selectedStudents).toEqual([s1.id, s2.id])
  })

  it('recordings can never be made public by a co-host or the owner', async () => {
    const w = await webinar({ accessMode: 'all', coHosts: [coHost.id] })
    const rec = track(
      'media',
      await payload.create({
        collection: 'media',
        data: { alt: 'rec', webinar: w.id } as any,
        file: textFile('l2-rec'),
        ...as(teacher),
      }),
    )

    // Co-host: may toggle "Show to students", but not unlink or make public
    const byCoHost = await payload.update({
      collection: 'media',
      id: rec.id,
      data: { webinar: null, isPublic: true, showToStudents: true } as any,
      depth: 0,
      ...as(coHost),
    })
    expect(byCoHost.webinar).toBe(w.id)
    expect(byCoHost.isPublic).toBe(false)
    expect(byCoHost.showToStudents).toBe(true)

    // Owner: may unlink, but a former recording stays non-public
    const byOwner = await payload.update({
      collection: 'media',
      id: rec.id,
      data: { webinar: null, isPublic: true } as any,
      depth: 0,
      ...as(teacher),
    })
    expect(byOwner.webinar ?? null).toBeNull()
    expect(byOwner.isPublic).toBe(false)

    // ...also when they ask again after unlinking it, or through a copy
    const again = await payload.update({
      collection: 'media',
      id: rec.id,
      data: { isPublic: true },
      depth: 0,
      ...as(teacher),
    })
    expect(again.isPublic).toBe(false)
    await expect(
      payload.duplicate({
        collection: 'media',
        id: rec.id,
        data: { isPublic: true },
        ...as(teacher),
      }),
    ).rejects.toThrow(/cannot be duplicated/)

    // Admin can still decide to publish it on purpose
    const byAdmin = await payload.update({
      collection: 'media',
      id: rec.id,
      data: { isPublic: true },
      depth: 0,
      ...as(admin),
    })
    expect(byAdmin.isPublic).toBe(true)
  })
})
