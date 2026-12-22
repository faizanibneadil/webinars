import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import config from '@/payload.config'

import { actAs } from '../helpers/nextHeaders'

// Deleting moves a record to the trash. Only an admin can restore it or delete it permanently.

vi.mock('next/headers', async () => (await import('../helpers/nextHeaders')).nextHeadersMock)
vi.mock('next/headers.js', async () => (await import('../helpers/nextHeaders')).nextHeadersMock)

const { loginAction, signupAction } = await import('@/actions/auth')
const { deleteCourse } = await import('@/actions/courses')
const { requestEnrollment, withdrawEnrollment } = await import('@/actions/enrollments')
const { deleteMyAccount } = await import('@/actions/users')
const { deleteWebinar, saveWebinar } = await import('@/actions/webinars')
const { findWebinarByMeeting } = await import('@/lib/realtimekit/webhook/findWebinarByMeeting')
const { activeEnrollmentWhere } = await import('@/utilities/activeEnrollmentWhere')
const { getPeople } = await import('@/utilities/getPeople')
const { getMyWebinars } = await import('@/utilities/getMyWebinars')
const { getMyCourses } = await import('@/utilities/getMyCourses')
const { webinarToForm } = await import('@/collections/Webinars/utilities/webinarToForm')
const { courseToForm } = await import('@/collections/Courses/utilities/courseToForm')

const prefix = `trash_${Date.now()}_`
type Slug = 'webinars' | 'courses' | 'enrollments' | 'media' | 'attendance' | 'users'

let payload: Payload
const made: { collection: Slug; id: number }[] = []

const makeUser = async (name: string, data: Record<string, unknown> = {}) => {
  const user = await payload.create({
    collection: 'users',
    data: { username: prefix + name, password: 'password123', name, ...data } as never,
    overrideAccess: true,
    context: { allowRoleChange: true },
  })
  made.push({ collection: 'users', id: user.id })
  const { token } = await payload.login({
    collection: 'users',
    data: { username: user.username!, password: 'password123' },
  })
  return { user, token: token! }
}
type Person = Awaited<ReturnType<typeof makeUser>>
let admin: Person, teacher: Person, student: Person

const create = async (collection: Slug, data: Record<string, unknown>) => {
  const doc = await payload.create({ collection, data: data as never, overrideAccess: true })
  made.push({ collection, id: doc.id })
  return doc.id
}
const makeClass = (extra: Record<string, unknown> = {}) =>
  create('webinars', {
    title: `${prefix}class`,
    duration: 60,
    startTime: new Date(Date.now() + 3600_000).toISOString(),
    status: 'scheduled',
    accessMode: 'all',
    host: teacher.user.id,
    ...extra,
  })

const as = (p: Person) => ({ user: p.user, overrideAccess: false }) as const
const inTrash = async (collection: Slug, id: number) => {
  const doc = await payload.findByID({
    collection,
    id,
    trash: true,
    depth: 0,
    overrideAccess: true,
  })
  return Boolean((doc as { deletedAt?: string | null }).deletedAt)
}
const isVisible = async (collection: Slug, id: number, p: Person) =>
  (await payload.count({ collection, where: { id: { equals: id } }, ...as(p) })).totalDocs === 1
const trash = (collection: Slug, id: number, p: Person) =>
  payload.update({
    collection,
    id,
    data: { deletedAt: new Date().toISOString() } as never,
    ...as(p),
  })
const restore = (collection: Slug, id: number, p: Person) =>
  payload.update({ collection, id, trash: true, data: { deletedAt: null } as never, ...as(p) })
const destroy = (collection: Slug, id: number, p: Person) =>
  payload.delete({ collection, id, trash: true, ...as(p) })

beforeAll(async () => {
  payload = await getPayload({ config: await config })
  admin = await makeUser('admin', { role: 'admin' })
  teacher = await makeUser('teacher', { role: 'teacher', teacherStatus: 'approved' })
  student = await makeUser('student')
})

afterAll(async () => {
  actAs(null)
  const order: Slug[] = ['attendance', 'media', 'enrollments', 'webinars', 'courses', 'users']
  for (const collection of order)
    for (const { id } of made.filter((m) => m.collection === collection))
      await payload
        .delete({ collection, id, trash: true, overrideAccess: true })
        .catch((): null => null)
})

describe('accounts in the trash', () => {
  it('a student deletes their own account: logged out, no login, username stays taken', async () => {
    const leaver = await makeUser('leaver')
    actAs(leaver.token)
    expect(await deleteMyAccount()).toEqual({ ok: true, data: null })
    expect(await inTrash('users', leaver.user.id)).toBe(true)

    // The old session is dead, and a new login is refused
    expect(await deleteMyAccount()).toMatchObject({ ok: false, status: 401 })
    const login = { username: leaver.user.username!, password: 'password123' }
    actAs(null)
    expect(await loginAction(login)).toMatchObject({ ok: false, status: 401 })

    // Neither a student nor a teacher can sign up with that username
    for (const teacherStatus of ['none', 'pending'] as const) {
      const res = await signupAction({ ...login, name: 'New', teacherStatus })
      expect(res).toMatchObject({ ok: false, status: 400 })
      expect((res as { fields?: object }).fields).toHaveProperty('username')
    }

    await restore('users', leaver.user.id, admin)
    expect(await loginAction(login)).toMatchObject({ ok: true })
  })

  it('nobody can delete another account or a teacher their own; admins can trash both', async () => {
    const other = await makeUser('other')
    const trash = (id: number, p: Person) =>
      payload.update({
        collection: 'users',
        id,
        data: { deletedAt: new Date().toISOString() },
        ...as(p),
      })
    await expect(trash(other.user.id, student)).rejects.toThrow()
    actAs(teacher.token)
    expect(await deleteMyAccount()).toMatchObject({ ok: false, status: 403 })
    await trash(other.user.id, admin)
    expect(await inTrash('users', other.user.id)).toBe(true)
  })

  it('keeps a teacher with scheduled classes out of the trash', async () => {
    const busy = await makeUser('busy', { role: 'teacher', teacherStatus: 'approved' })
    await makeClass({ host: busy.user.id })
    await expect(
      payload.update({
        collection: 'users',
        id: busy.user.id,
        data: { deletedAt: new Date().toISOString() },
        ...as(admin),
      }),
    ).rejects.toThrow('still hosts 1')
  })

  it('keeps names in old lists, hides requests, and classes that picked them still save', async () => {
    const gone = await makeUser('gone')
    const picked = await makeClass({ accessMode: 'selected', selectedStudents: [gone.user.id] })
    const course = await create('courses', {
      title: `${prefix}course`,
      accessMode: 'enrollment',
      teacher: teacher.user.id,
    })
    const request = await create('enrollments', { student: gone.user.id, course })
    const waiting = async (p: Person) => {
      const where = { and: [{ id: { equals: request } }, activeEnrollmentWhere(p.user)] }
      return (await payload.count({ collection: 'enrollments', where, ...as(p) })).totalDocs
    }
    for (const p of [teacher, admin]) expect(await waiting(p)).toBe(1)
    actAs(gone.token)
    await deleteMyAccount()

    for (const p of [teacher, admin]) expect(await waiting(p)).toBe(0)
    expect((await getPeople([gone.user.id])).get(gone.user.id)?.name).toBe('gone')
    const w = await payload.findByID({
      collection: 'webinars',
      id: picked,
      depth: 0,
      overrideAccess: true,
    })
    actAs(teacher.token)
    const saved = await saveWebinar(picked, {
      title: 'Renamed',
      description: null,
      topic: null,
      thumbnail: null,
      startTime: w.startTime,
      duration: w.duration,
      course: null,
      accessMode: 'selected',
      selectedStudents: [gone.user.id],
      coHosts: [],
      features: w.features,
    })
    expect(saved).toMatchObject({ ok: true })
  })
})

describe('edit forms and people who are gone', () => {
  it('the edit forms keep trashed students, co-hosts and thumbnail, also for an admin', async () => {
    const coHost = await makeUser('cohost', { role: 'teacher', teacherStatus: 'approved' })
    const gone = await makeUser('picked')
    const image = await payload.db.create({
      collection: 'media',
      data: { alt: 'thumb', filename: `${prefix}t.png`, mimeType: 'image/png', isPublic: true },
    })
    const imageId = Number(image.id)
    made.push({ collection: 'media', id: imageId })
    const picks = {
      accessMode: 'selected',
      thumbnail: imageId,
      selectedStudents: [gone.user.id, student.user.id],
      coHosts: [coHost.user.id],
    }
    const classId = await makeClass(picks)
    const courseId = await create('courses', {
      title: `${prefix}picks`,
      teacher: teacher.user.id,
      ...picks,
    })
    for (const { user } of [gone, coHost]) await trash('users', user.id, admin)
    await trash('media', imageId, admin)

    for (const p of [admin, teacher]) {
      actAs(p.token)
      const [webinar] = await getMyWebinars(p.user, { extra: { id: { equals: classId } } })
      const course = (await getMyCourses(p.user)).find((c) => c.id === courseId)
      for (const form of [await webinarToForm(webinar!), await courseToForm(course!)]) {
        expect(form.selectedStudents.map((s) => s.id)).toEqual(picks.selectedStudents)
        expect(form.selectedStudents[0]?.name).toBe('picked')
        expect(form.coHosts.map((c) => c.id)).toEqual(picks.coHosts)
        expect(form.thumbnail?.id).toBe(imageId)
      }
    }
    // But nobody can newly pick a trashed account
    const other = await makeClass()
    const add = { selectedStudents: [gone.user.id] }
    await expect(
      payload.update({ collection: 'webinars', id: other, data: add, ...as(admin) }),
    ).rejects.toThrow('selectedStudents')
  })

  it('a class and a course can be deleted and restored after their people changed role', async () => {
    const former = await makeUser('former', { role: 'teacher', teacherStatus: 'approved' })
    const promoted = await makeUser('promoted')
    const people = { coHosts: [former.user.id], selectedStudents: [promoted.user.id] }
    const classId = await makeClass({ accessMode: 'selected', ...people })
    const courseId = await create('courses', {
      title: `${prefix}roles`,
      accessMode: 'selected',
      teacher: former.user.id,
      selectedStudents: people.selectedStudents,
    })
    const setStatus = (p: Person, teacherStatus: 'approved' | 'removed') =>
      payload.update({
        collection: 'users',
        id: p.user.id,
        data: { teacherStatus },
        ...as(admin),
      })
    await setStatus(former, 'removed')
    await setStatus(promoted, 'approved')

    await trash('webinars', classId, teacher)
    await restore('webinars', classId, admin)
    await trash('courses', courseId, admin)
    await restore('courses', courseId, admin)
    expect(await inTrash('webinars', classId)).toBe(false)
    expect(await inTrash('courses', courseId)).toBe(false)
  })
})

describe('classes, courses, requests and files in the trash', () => {
  it('a saved file cannot be replaced by another one', async () => {
    const file = (name: string) => ({
      name,
      data: Buffer.from('hello'),
      mimetype: 'text/plain',
      size: 5,
    })
    const doc = await payload.create({
      collection: 'media',
      data: { alt: 'file' },
      file: file(`${prefix}a.txt`),
      ...as(teacher),
    })
    made.push({ collection: 'media', id: doc.id })
    const update = (extra: object) =>
      payload.update({
        collection: 'media',
        id: doc.id,
        data: { alt: 'renamed' },
        ...extra,
        ...as(teacher),
      })
    await expect(update({ file: file(`${prefix}b.txt`) })).rejects.toThrow()
    expect(await update({})).toMatchObject({ alt: 'renamed', filename: doc.filename })
  })

  it('a deleted class disappears for everyone, keeps its records, and comes back whole', async () => {
    const id = await makeClass({ meetingId: `${prefix}meeting` })
    const attendance = await create('attendance', {
      student: student.user.id,
      webinar: id,
      joinedAt: new Date().toISOString(),
    })
    const recording = await payload.db.create({
      collection: 'media',
      data: {
        alt: 'rec',
        filename: `${prefix}rec.mp4`,
        mimeType: 'video/mp4',
        filesize: 1,
        owner: teacher.user.id,
        webinar: id,
        showToStudents: true,
        isPublic: false,
      },
    })
    const recordingId = Number(recording.id)
    made.push({ collection: 'media', id: recordingId })
    expect(await isVisible('media', recordingId, student)).toBe(true)

    actAs(student.token)
    expect(await deleteWebinar(id)).toMatchObject({ ok: false, status: 403 })
    actAs(teacher.token)
    expect(await deleteWebinar(id)).toEqual({ ok: true, data: null })

    expect(await isVisible('webinars', id, student)).toBe(false)
    expect(await isVisible('webinars', id, teacher)).toBe(false)
    expect(await isVisible('media', recordingId, student)).toBe(false)
    expect(await inTrash('attendance', attendance)).toBe(false)
    // A recording that finishes later still finds its class
    const req = { payload } as never
    expect((await findWebinarByMeeting(req, `${prefix}meeting`))?.id).toBe(id)

    await restore('webinars', id, admin)
    expect(await isVisible('webinars', id, student)).toBe(true)
    expect(await isVisible('media', recordingId, student)).toBe(true)
  })

  it('a live class cannot be deleted', async () => {
    const id = await makeClass({ status: 'live' })
    actAs(teacher.token)
    expect(await deleteWebinar(id)).toMatchObject({ ok: false, status: 400 })
    expect(await inTrash('webinars', id)).toBe(false)
  })

  it('only an admin sees, restores or permanently deletes trash, and nothing skips it', async () => {
    const id = await makeClass()
    // Not even an admin deletes a record that is not in the trash
    for (const p of [teacher, admin])
      await expect(payload.delete({ collection: 'webinars', id, ...as(p) })).rejects.toThrow()
    actAs(teacher.token)
    await deleteWebinar(id)

    const peek = (p: Person) =>
      payload.count({
        collection: 'webinars',
        where: { id: { equals: id } },
        trash: true,
        ...as(p),
      })
    expect((await peek(teacher)).totalDocs).toBe(0)
    expect((await peek(admin)).totalDocs).toBe(1)
    await expect(restore('webinars', id, teacher)).rejects.toThrow()
    await expect(destroy('webinars', id, teacher)).rejects.toThrow()

    await destroy('webinars', id, admin)
    await expect(inTrash('webinars', id)).rejects.toThrow()
  })

  it('a student takes a request back and asks again', async () => {
    const webinar = await makeClass({ accessMode: 'enrollment' })
    actAs(student.token)
    const first = await requestEnrollment({ webinar })
    if (!first.ok) throw new Error('request failed')
    made.push({ collection: 'enrollments', id: first.data.id })

    // Taking it back cannot be used to approve it
    await payload.update({
      collection: 'enrollments',
      id: first.data.id,
      data: { deletedAt: new Date().toISOString(), status: 'approved' },
      ...as(student),
    })
    const old = await payload.findByID({
      collection: 'enrollments',
      id: first.data.id,
      trash: true,
      overrideAccess: true,
    })
    expect(old.status).toBe('pending')

    const second = await requestEnrollment({ webinar })
    if (!second.ok) throw new Error('second request failed')
    made.push({ collection: 'enrollments', id: second.data.id })
    expect(await requestEnrollment({ webinar })).toMatchObject({ ok: false, status: 400 })
    await expect(restore('enrollments', first.data.id, admin)).rejects.toThrow()
    expect(await withdrawEnrollment(second.data.id)).toEqual({ ok: true, data: null })
    expect(await inTrash('enrollments', second.data.id)).toBe(true)
  })

  it('a course goes to the trash once it has no classes, and stops giving access', async () => {
    const course = await create('courses', {
      title: `${prefix}c2`,
      accessMode: 'all',
      teacher: teacher.user.id,
    })
    const id = await makeClass({ course, accessMode: 'course' })
    actAs(teacher.token)
    expect(await deleteCourse(course)).toMatchObject({ ok: false, status: 400 })
    await deleteWebinar(id)
    expect(await deleteCourse(course)).toEqual({ ok: true, data: null })
    expect(await isVisible('courses', course, student)).toBe(false)
    // A class restored alone does not open up through its trashed course
    await expect(destroy('courses', course, admin)).rejects.toThrow('counting the trash')
    await restore('webinars', id, admin)
    expect(await isVisible('webinars', id, student)).toBe(false)
  })
})
