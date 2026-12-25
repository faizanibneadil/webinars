import { getPayload, Payload } from 'payload'
import config from '@/payload.config'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getMyEnrollments } from '@/utilities/getMyEnrollments'
import { canJoinClass } from '@/utilities/canJoinClass'
import { hasCourseAccess } from '@/utilities/hasCourseAccess'
import { enrollState } from '@/utilities/enrollState'
import { searchWhere } from '@/utilities/searchWhere'
import { findClasses } from '@/utilities/findClasses'
import { findCourses } from '@/utilities/findCourses'
import { findMyUpcoming } from '@/utilities/findMyUpcoming'
import { coursePreview } from '@/utilities/coursePreview'
import { findRecordings } from '@/utilities/findRecordings'
import { findClassAttendance } from '@/utilities/findClassAttendance'
import { d1Of } from '@/db/d1Of'
import { getRequest } from '@/lib/request'
import { findMyAttendance } from '@/utilities/findMyAttendance'
import { trashAs } from '../helpers/trash'

// Data helpers behind the student pages (/student).

let payload: Payload
const prefix = `t6_${Date.now()}_`
const users: number[] = []
const cleanup: { collection: any; id: number }[] = []

const makeUser = async (name: string, role: 'teacher' | 'student') => {
  const doc = await payload.create({
    collection: 'users',
    data: {
      username: prefix + name,
      password: 'secret123',
      name: `${prefix}${name}`,
      role,
      teacherStatus: role === 'teacher' ? 'approved' : 'none',
    } as any,
    overrideAccess: true,
    context: { allowRoleChange: true },
  })
  users.push(doc.id)
  return doc
}
const track = <T extends { id: number }>(collection: string, doc: T): T => {
  cleanup.push({ collection, id: doc.id })
  return doc
}
const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString()

describe('student pages data', () => {
  let teacher: any, s1: any, s2: any
  let openClass: any, enrollClass: any, pickedClass: any, draftClass: any
  let course: any, courseClass: any, endedClass: any

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    teacher = await makeUser('teacher', 'teacher')
    s1 = await makeUser('s1', 'student')
    s2 = await makeUser('s2', 'student')
    const mk = (data: Record<string, unknown>) =>
      payload
        .create({
          collection: 'webinars',
          data: { duration: 60, startTime: inHours(2), status: 'scheduled', ...data } as any,
          overrideAccess: true,
        })
        .then((d) => track('webinars', d))
    openClass = await mk({ title: `${prefix}Open algebra`, accessMode: 'all', host: teacher.id })
    enrollClass = await mk({
      title: `${prefix}Enroll physics`,
      accessMode: 'enrollment',
      host: teacher.id,
    })
    pickedClass = await mk({
      title: `${prefix}Picked chemistry`,
      accessMode: 'selected',
      selectedStudents: [s2.id],
      host: teacher.id,
    })
    draftClass = await mk({
      title: `${prefix}Draft`,
      accessMode: 'all',
      status: 'draft',
      host: teacher.id,
    })
    endedClass = await mk({
      title: `${prefix}Ended`,
      accessMode: 'all',
      status: 'ended',
      host: teacher.id,
      features: { attendance: true },
    })
    course = track(
      'courses',
      await payload.create({
        collection: 'courses',
        data: { title: `${prefix}Course`, accessMode: 'enrollment', teacher: teacher.id } as any,
        overrideAccess: true,
      }),
    )
    courseClass = await mk({
      title: `${prefix}Course class 1`,
      course: course.id,
      accessMode: 'course',
      host: teacher.id,
    })
  })

  afterAll(async () => {
    for (const c of cleanup.reverse()) {
      await payload
        .delete({ collection: c.collection, id: c.id, overrideAccess: true })
        .catch(() => {})
    }
    for (const id of users) {
      await payload.delete({ collection: 'users', id, overrideAccess: true }).catch(() => {})
    }
  })

  it('lists visible classes, never drafts or classes picked for someone else', async () => {
    const list = await findClasses(payload, s1, { where: searchWhere(prefix, ['title']) })
    const ids = list.map((w) => w.id)
    expect(ids).toContain(openClass.id)
    expect(ids).toContain(enrollClass.id) // visible so the student can ask to join
    expect(ids).not.toContain(pickedClass.id)
    expect(ids).not.toContain(draftClass.id)
    expect(ids).not.toContain(courseClass.id) // course needs approval first

    const s2ids = (await findClasses(payload, s2, { where: searchWhere(prefix, ['title']) })).map(
      (w) => w.id,
    )
    expect(s2ids).toContain(pickedClass.id)
  })

  it('search matches title words', async () => {
    const list = await findClasses(payload, s1, { where: searchWhere(`${prefix}Open`, ['title']) })
    expect(list.map((w) => w.id)).toEqual([openClass.id])
  })

  it('join needs an approved enrollment for enrollment classes', async () => {
    let mine = await getMyEnrollments(payload, s1)
    expect(canJoinClass(openClass, mine)).toBe(true)
    expect(canJoinClass(enrollClass, mine)).toBe(false)
    expect(enrollState('webinar', enrollClass, mine)).toBe('none')
    expect(enrollState('webinar', openClass, mine)).toBeNull()

    const upcoming = (await findMyUpcoming(payload, s1, mine)).map((w) => w.id)
    expect(upcoming).toContain(openClass.id)
    expect(upcoming).not.toContain(enrollClass.id)
    expect(upcoming).not.toContain(endedClass.id)

    // Student asks (as the page does, through the API with their own access)
    const req = track(
      'enrollments',
      await payload.create({
        collection: 'enrollments',
        data: { webinar: enrollClass.id } as any,
        user: s1,
        overrideAccess: false,
      }),
    )
    mine = await getMyEnrollments(payload, s1)
    expect(enrollState('webinar', enrollClass, mine)).toMatchObject({ status: 'pending' })
    expect(canJoinClass(enrollClass, mine)).toBe(false)

    // A pending request can be taken back by the student
    await trashAs(payload, s1, 'enrollments', req.id)
    mine = await getMyEnrollments(payload, s1)
    expect(enrollState('webinar', enrollClass, mine)).toBe('none')

    // Approved by the teacher -> joinable and in "coming up"
    const again = track(
      'enrollments',
      await payload.create({
        collection: 'enrollments',
        data: { webinar: enrollClass.id } as any,
        user: s1,
        overrideAccess: false,
      }),
    )
    await payload.update({
      collection: 'enrollments',
      id: again.id,
      data: { status: 'approved' },
      user: teacher,
      overrideAccess: false,
    })
    mine = await getMyEnrollments(payload, s1)
    expect(canJoinClass(enrollClass, mine)).toBe(true)
    expect((await findMyUpcoming(payload, s1, mine)).map((w) => w.id)).toContain(enrollClass.id)
  })

  it('course preview shows class titles before approval, access after', async () => {
    const [c] = await findCourses(payload, s1, { where: { id: { equals: course.id } } })
    expect(c?.id).toBe(course.id)
    let mine = await getMyEnrollments(payload, s1)
    expect(hasCourseAccess(c, mine)).toBe(false)
    const preview = await coursePreview(payload, course.id)
    expect(preview.map((p) => p.id)).toEqual([courseClass.id])
    expect(Object.keys(preview[0]).sort()).toEqual(
      ['duration', 'id', 'startTime', 'status', 'title'].sort(),
    )

    const e = track(
      'enrollments',
      await payload.create({
        collection: 'enrollments',
        data: { course: course.id } as any,
        user: s1,
        overrideAccess: false,
      }),
    )
    await payload.update({
      collection: 'enrollments',
      id: e.id,
      data: { status: 'approved' },
      user: teacher,
      overrideAccess: false,
    })
    mine = await getMyEnrollments(payload, s1)
    expect(hasCourseAccess(c, mine)).toBe(true)
    const list = await findClasses(payload, s1, { where: { course: { equals: course.id } } })
    expect(list.map((w) => w.id)).toEqual([courseClass.id])
  })

  it('recordings: only shared ones, of picked classes or open classes the student joined', async () => {
    const mkRec = (webinar: number, showToStudents: boolean) =>
      payload
        .create({
          collection: 'media',
          data: { alt: `${prefix}rec`, webinar, showToStudents, owner: teacher.id } as any,
          file: {
            data: Buffer.from('fake video'),
            mimetype: 'video/mp4',
            name: `${prefix}${webinar}-${showToStudents}.mp4`,
            size: 10,
          },
          overrideAccess: true,
        })
        .then((d) => track('media', d))
    // Open classes: recordings only for students who joined (s1 joined openClass)
    track(
      'attendance',
      await payload.create({
        collection: 'attendance',
        data: { student: s1.id, webinar: openClass.id, joinedAt: new Date().toISOString() },
        overrideAccess: true,
      }),
    )
    const shared = await mkRec(openClass.id, true)
    const hidden = await mkRec(openClass.id, false)
    const missed = await mkRec(endedClass.id, true)
    const otherStudents = await mkRec(pickedClass.id, true)

    const s1recs = (await findRecordings(payload, s1)).map((m) => m.id)
    expect(s1recs).toContain(shared.id)
    expect(s1recs).not.toContain(hidden.id)
    expect(s1recs).not.toContain(missed.id)
    expect(s1recs).not.toContain(otherStudents.id)
    expect((await findRecordings(payload, s2, { id: shared.id })).length).toBe(0)
    expect((await findRecordings(payload, s1, { id: otherStudents.id })).length).toBe(0)
    expect((await findRecordings(payload, s2, { id: otherStudents.id })).length).toBe(1)
  })

  it('attendance: own rows only, summed per class', async () => {
    const t0 = Date.now() - 3 * 3600_000
    for (const [student, from, to] of [
      [s1.id, 0, 20],
      [s1.id, 30, 45],
      [s2.id, 0, 60],
    ] as const) {
      track(
        'attendance',
        await payload.create({
          collection: 'attendance',
          data: {
            student,
            webinar: endedClass.id,
            joinedAt: new Date(t0 + from * 60_000).toISOString(),
            leftAt: new Date(t0 + to * 60_000).toISOString(),
          },
          overrideAccess: true,
        }),
      )
    }
    const lines = await findMyAttendance(payload, s1)
    const line = lines.find((l) => l.webinar.id === endedClass.id)
    expect(line).toMatchObject({ minutes: 35, joins: 2, inClass: false })
  })

  it('attendance: overlapping joins count once, for the student and the teacher', async () => {
    const klass = track(
      'webinars',
      await payload.create({
        collection: 'webinars',
        data: {
          title: `${prefix}reconnects`,
          startTime: inHours(-3),
          duration: 60,
          status: 'ended',
          accessMode: 'all',
          host: teacher.id,
          features: { attendance: true },
        } as any,
        overrideAccess: true,
      }),
    )
    // 1200 connections, one starting every 3 seconds and each lasting a minute: 61 minutes,
    // like a phone that kept reconnecting. Written in one statement to keep the test fast.
    const start = Date.now() - 3 * 3600_000
    const d1 = d1Of({ payload } as never)!
    await d1
      .prepare(
        `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < 1199)
         INSERT INTO attendance (student_id, webinar_id, joined_at, left_at, updated_at, created_at)
         SELECT ?1, ?2,
           strftime('%Y-%m-%dT%H:%M:%fZ', ?3 + i * 3, 'unixepoch'),
           strftime('%Y-%m-%dT%H:%M:%fZ', ?3 + i * 3 + 60, 'unixepoch'),
           ?4, ?4 FROM n`,
      )
      .bind(s1.id, klass.id, Math.floor(start / 1000), new Date().toISOString())
      .run()
    // A second student who joined last, and is still there on one of two devices
    for (const [from, to] of [
      [150, 170],
      [160, null],
    ] as const)
      await payload.create({
        collection: 'attendance',
        data: {
          student: s2.id,
          webinar: klass.id,
          joinedAt: new Date(start + from * 60_000).toISOString(),
          leftAt: to ? new Date(start + to * 60_000).toISOString() : null,
        },
        overrideAccess: true,
      })

    const mine = (await findMyAttendance(payload, s1)).find((l) => l.webinar.id === klass.id)
    expect(mine).toMatchObject({ minutes: 61, joins: 1200, inClass: false })

    const lines = await findClassAttendance(await getRequest(teacher), klass.id)
    expect(lines).toMatchObject([
      { studentId: s1.id, minutes: 61, joins: 1200, inClass: false },
      { studentId: s2.id, minutes: 30, joins: 2, inClass: true },
    ])
    await d1.prepare('DELETE FROM attendance WHERE webinar_id = ?1').bind(klass.id).run()
  })
})
