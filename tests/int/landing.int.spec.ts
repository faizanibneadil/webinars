import { getPayload, Payload } from 'payload'
import config from '@/payload.config'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { findUpcomingPublicClasses } from '@/utilities/findUpcomingPublicClasses'
import { findPublicCourses } from '@/utilities/findPublicCourses'

// The landing page reads classes and courses without a session (overrideAccess), so the
// DTOs must carry only public fields and must leave out picked-student and draft classes.

const prefix = `w7l_${Date.now()}_`
const HOUR = 3600_000
// Far in the future, so only this test's classes are "upcoming" at that time
const base = Date.UTC(2041, 0, 1)
let payload: Payload
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const made: { collection: 'users' | 'courses' | 'webinars'; id: any }[] = []

const create = async (collection: 'users' | 'courses' | 'webinars', data: object) => {
  const doc = await payload.create({
    collection,
    data: data as never,
    overrideAccess: true,
    context: { allowRoleChange: true },
  })
  made.push({ collection, id: doc.id })
  return doc
}

const klass = (title: string, offsetH: number, extra: object) =>
  create('webinars', {
    title: prefix + title,
    host: made[0].id,
    startTime: new Date(base + offsetH * HOUR).toISOString(),
    duration: 45,
    status: 'scheduled',
    accessMode: 'all',
    meetingId: `${prefix}${title}-meeting`,
    ...extra,
  })

beforeAll(async () => {
  payload = await getPayload({ config: await config })
  const teacher = await create('users', {
    username: `${prefix}t`,
    password: 'password123',
    name: 'Landing Teacher',
    email: `${prefix}t@example.com`,
    role: 'teacher',
    teacherStatus: 'approved',
  })
  const student = await create('users', {
    username: `${prefix}s`,
    password: 'password123',
    name: 'Landing Student',
    role: 'student',
  })
  const open = await create('courses', {
    title: `${prefix}open course`,
    teacher: teacher.id,
    accessMode: 'all',
  })
  const ask = await create('courses', {
    title: `${prefix}ask course`,
    teacher: teacher.id,
    accessMode: 'enrollment',
  })
  const picked = await create('courses', {
    title: `${prefix}picked course`,
    teacher: teacher.id,
    accessMode: 'selected',
    selectedStudents: [student.id],
  })
  await klass('open', 1, { selectedStudents: [student.id], removedStudents: [student.id] })
  await klass('ask', 2, { accessMode: 'enrollment' })
  await klass('in open course', 3, { course: open.id, accessMode: 'course' })
  await klass('in ask course', 4, { course: ask.id, accessMode: 'course' })
  await klass('in picked course', 5, { course: picked.id, accessMode: 'course' })
  await klass('picked', 6, { accessMode: 'selected', selectedStudents: [student.id] })
  await klass('draft', 7, { status: 'draft' })
  await klass('cancelled', 8, { status: 'cancelled' })
}, 60_000)

afterAll(async () => {
  for (const { collection, id } of [...made].reverse()) {
    await payload.delete({ collection, id, overrideAccess: true }).catch((): undefined => undefined)
  }
})

describe('landing data', () => {
  it('lists only public, published classes, as plain DTOs', async () => {
    const classes = await findUpcomingPublicClasses(payload, 10, base)
    const mine = classes.filter((c) => c.title.startsWith(prefix))
    expect(mine.map((c) => [c.title.slice(prefix.length), c.join, c.courseTitle])).toEqual([
      ['open', 'open', null],
      ['ask', 'ask', null],
      ['in open course', 'open', `${prefix}open course`],
      ['in ask course', 'ask', `${prefix}ask course`],
    ])
    for (const c of mine) {
      expect(Object.keys(c).sort()).toEqual(
        ['courseTitle', 'duration', 'id', 'join', 'startTime', 'title'].sort(),
      )
    }
    const text = JSON.stringify(classes)
    for (const secret of ['meeting', '@example.com', 'selectedStudents', 'removedStudents']) {
      expect(text).not.toContain(secret)
    }
  })

  it('lists open and approval courses with classes, never picked-student courses', async () => {
    const courses = await findPublicCourses(payload, 20)
    const mine = courses.filter((c) => c.title.startsWith(prefix))
    expect(mine.map((c) => [c.title.slice(prefix.length), c.join, c.classCount]).sort()).toEqual([
      ['ask course', 'ask', 1],
      ['open course', 'open', 1],
    ])
    for (const c of mine) {
      expect(Object.keys(c).sort()).toEqual(['classCount', 'id', 'join', 'title'])
    }
  })
})
