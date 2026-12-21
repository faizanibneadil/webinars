import { getPayload, type Payload, type PayloadRequest, createPayloadRequest } from 'payload'
import config from '@/payload.config'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { actAs, fakeRequest } from '../helpers/nextHeaders'

// Server actions (src/actions) and the shared server functions behind them. The actions read
// the caller from `next/headers`, which is mocked here (tests/helpers/nextHeaders.ts).

vi.mock('next/headers', async () => (await import('../helpers/nextHeaders')).nextHeadersMock)
vi.mock('next/headers.js', async () => (await import('../helpers/nextHeaders')).nextHeadersMock)

const { loginAction, logoutAction, signupAction } = await import('@/actions/auth')
const { saveCourse, deleteCourse } = await import('@/actions/courses')
const { searchPeople } = await import('@/actions/directory')
const { requestEnrollment, setEnrollmentStatus, withdrawEnrollment } =
  await import('@/actions/enrollments')
const { liveStatus, startClass, setStudentRemoval, getRecording } = await import('@/actions/live')
const { setRecordingVisibility, uploadImage } = await import('@/actions/media')
const { removeTeacher, requestTeacherAccess, setTeacherStatus } = await import('@/actions/users')
const { deleteWebinar, saveWebinar, setWebinarStatus } = await import('@/actions/webinars')
const { getLiveStatus } = await import('@/services/liveClass/getLiveStatus')
const { startWebinar } = await import('@/services/liveClass/startWebinar')
const { searchDirectory } = await import('@/services/directory')
const { removeTeacherAccess } = await import('@/services/teachers')
const { LOGIN_FAILED_MESSAGE } = await import('@/lib/authRules')

const prefix = `sa_${Date.now()}_`
let payload: Payload
const users: number[] = []
const webinars: number[] = []
const courses: number[] = []
const media: number[] = []

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any

const makeUser = async (name: string, data: Record<string, unknown>) => {
  const user = await payload.create({
    collection: 'users',
    data: { username: prefix + name, password: 'password123', name, ...data } as never,
    overrideAccess: true,
    context: { allowRoleChange: true },
  })
  users.push(user.id)
  const { token } = await payload.login({
    collection: 'users',
    data: { username: user.username!, password: 'password123' },
  })
  return { user, token: token! }
}

const reqFor = (user: Json): Promise<PayloadRequest> => createPayloadRequest({ payload, user })

const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString()

const makeClass = async (title: string, host: number, extra: Record<string, unknown> = {}) => {
  const w = await payload.create({
    collection: 'webinars',
    data: {
      title: prefix + title,
      duration: 60,
      startTime: inHours(2),
      status: 'scheduled',
      accessMode: 'all',
      host,
      ...extra,
    } as never,
    overrideAccess: true,
  })
  webinars.push(w.id)
  return w
}

// A 1x1 PNG
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
)

let admin: Awaited<ReturnType<typeof makeUser>>
let teacher: Awaited<ReturnType<typeof makeUser>>
let other: Awaited<ReturnType<typeof makeUser>>
let student: Awaited<ReturnType<typeof makeUser>>
let outsider: Awaited<ReturnType<typeof makeUser>>

beforeAll(async () => {
  payload = await getPayload({ config: await config })
  // RealtimeKit is not configured in this file
  delete process.env.REALTIMEKIT_APP_ID
  delete process.env.REALTIMEKIT_API_TOKEN
  delete process.env.REALTIMEKIT_ACCOUNT_ID
  admin = await makeUser('admin', { role: 'admin' })
  teacher = await makeUser('teacher', { role: 'teacher', teacherStatus: 'approved' })
  other = await makeUser('other', { role: 'teacher', teacherStatus: 'approved' })
  student = await makeUser('student', { role: 'student' })
  outsider = await makeUser('outsider', { role: 'student' })
})

afterAll(async () => {
  const del = async (collection: 'webinars' | 'courses' | 'media' | 'users', ids: number[]) => {
    if (ids.length)
      await payload
        .delete({ collection, where: { id: { in: ids } }, overrideAccess: true })
        .catch((): null => null)
  }
  await del('webinars', webinars)
  await del('courses', courses)
  await del('media', media)
  await payload
    .delete({
      collection: 'users',
      where: { username: { like: prefix } },
      overrideAccess: true,
    })
    .catch((): null => null)
  await del('users', users)
})

describe('who is calling', () => {
  it('reads the user from the cookie of a same-origin action request', async () => {
    actAs(teacher.token)
    const res = await searchPeople({ kind: 'student', q: prefix })
    expect(res.ok).toBe(true)
  })

  it('refuses the cookie when the request comes from another site', async () => {
    actAs(teacher.token, { origin: 'https://evil.example' })
    const res = await searchPeople({ kind: 'student', q: prefix })
    expect(res).toMatchObject({ ok: false, status: 401, error: 'Please log in.' })
  })

  it('answers 401 without a login', async () => {
    actAs(null)
    expect(await setWebinarStatus(1, 'scheduled')).toMatchObject({ ok: false, status: 401 })
    expect(await liveStatus(1)).toMatchObject({ ok: false, status: 401 })
  })
})

describe('auth actions', () => {
  it('logs in with the same cookie as the REST login, and one text for wrong details', async () => {
    actAs(null)
    const wrong = await loginAction({ username: prefix + 'student', password: 'nope-nope' })
    expect(wrong).toEqual({ ok: false, status: 401, error: LOGIN_FAILED_MESSAGE })
    const unknown = await loginAction({ username: prefix + 'nobody', password: 'password123' })
    expect(unknown).toEqual({ ok: false, status: 401, error: LOGIN_FAILED_MESSAGE })
    expect(fakeRequest.setCookies).toHaveLength(0)

    const good = await loginAction({ username: ` ${prefix}STUDENT `, password: 'password123' })
    expect(good).toEqual({ ok: true, data: null })
    const cookie = fakeRequest.setCookies.find((c) => c.name === 'payload-token')
    expect(cookie?.value).toBeTruthy()
    expect(cookie?.options).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/' })
    // 7 days
    const days = ((cookie!.options.expires as Date).getTime() - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(6.9)
  })

  it('sign-up makes a student (a teacher sign-up only asks) and logs in', async () => {
    actAs(null)
    const res = await signupAction({
      name: 'New Person',
      username: prefix + 'newbie',
      password: 'password123',
      teacherStatus: 'pending',
    })
    expect(res).toEqual({ ok: true, data: { loggedIn: true } })
    const { docs } = await payload.find({
      collection: 'users',
      where: { username: { equals: prefix + 'newbie' } },
      overrideAccess: true,
    })
    expect(docs[0]).toMatchObject({ role: 'student', teacherStatus: 'pending' })
    expect(fakeRequest.setCookies.some((c) => c.name === 'payload-token' && c.value)).toBe(true)
  })

  it('sign-up answers per-field errors (taken username, short password)', async () => {
    actAs(null)
    const taken = await signupAction({
      name: 'Copy',
      username: prefix + 'student',
      password: 'password123',
    })
    expect(taken.ok).toBe(false)
    expect((taken as Json).fields?.username).toBeTruthy()
    const short = await signupAction({ name: 'Short', username: prefix + 'shorty', password: 'x' })
    expect(short).toMatchObject({
      ok: false,
      status: 400,
      fields: { password: expect.any(String) },
    })
  })

  it('logout expires the cookie', async () => {
    actAs(outsider.token)
    expect(await logoutAction()).toEqual({ ok: true, data: null })
    const cookie = fakeRequest.setCookies.find((c) => c.name === 'payload-token')
    expect(cookie?.value).toBe('')
    expect((cookie?.options.expires as Date).getTime()).toBeLessThan(Date.now())
    // Logged out already: still fine
    actAs(null)
    expect(await logoutAction()).toEqual({ ok: true, data: null })
    // Log the outsider back in for the tests below (logout removed that session)
    outsider.token = (
      await payload.login({
        collection: 'users',
        data: { username: prefix + 'outsider', password: 'password123' },
      })
    ).token!
  })
})

describe('users actions', () => {
  it('a student can ask to teach; only an admin can approve or remove', async () => {
    const asker = await makeUser('asker', { role: 'student' })
    actAs(asker.token)
    expect(await requestTeacherAccess()).toMatchObject({
      ok: true,
      data: { role: 'student', teacherStatus: 'pending' },
    })
    // Approving yourself does nothing (the Users hook keeps the status)
    const self = await setTeacherStatus(asker.user.id, 'approved')
    expect(self).toMatchObject({ ok: true, data: { role: 'student', teacherStatus: 'pending' } })
    // Someone else's account: not found for a non-admin
    expect(await setTeacherStatus(student.user.id, 'pending')).toMatchObject({ ok: false })
    expect(await removeTeacher(teacher.user.id, 'keep')).toMatchObject({ ok: false, status: 403 })

    actAs(admin.token)
    expect(await setTeacherStatus(asker.user.id, 'approved')).toMatchObject({
      ok: true,
      data: { role: 'teacher', teacherStatus: 'approved' },
    })
    expect(await removeTeacher(asker.user.id, 'keep')).toMatchObject({
      ok: true,
      data: { user: { role: 'student', teacherStatus: 'removed' }, ended: 0, cancelled: 0 },
    })
  })

  it('removeTeacherAccess (shared with the REST endpoint) checks the caller', async () => {
    expect(await removeTeacherAccess(await reqFor(null), teacher.user.id)).toMatchObject({
      ok: false,
      status: 401,
    })
    expect(await removeTeacherAccess(await reqFor(teacher.user), other.user.id)).toMatchObject({
      ok: false,
      status: 403,
    })
    expect(await removeTeacherAccess(await reqFor(admin.user), admin.user.id)).toMatchObject({
      ok: false,
      status: 400,
    })
  })
})

describe('directory', () => {
  it('only teachers search, and only students or approved teachers come back', async () => {
    expect(await searchDirectory(await reqFor(student.user), { q: prefix })).toMatchObject({
      ok: false,
      status: 403,
    })
    const res = (await searchDirectory(await reqFor(teacher.user), {
      kind: 'student',
      q: prefix,
      exclude: [outsider.user.id],
    })) as Json
    expect(res.ok).toBe(true)
    const ids = res.data.docs.map((d: Json) => d.id)
    expect(ids).toContain(student.user.id)
    expect(ids).not.toContain(outsider.user.id)
    expect(ids).not.toContain(admin.user.id)
    const byId = (await searchDirectory(await reqFor(teacher.user), {
      ids: [admin.user.id, other.user.id],
    })) as Json
    expect(byId.data.docs.map((d: Json) => d.id)).toEqual([other.user.id])
  })
})

describe('courses and classes', () => {
  it('saves with the same access rules and per-field errors as the REST API', async () => {
    actAs(student.token)
    const denied = await saveCourse(null, {
      title: 'Nope',
      description: null,
      thumbnail: null,
      accessMode: 'all',
      selectedStudents: [],
      coHosts: [],
    })
    expect(denied).toMatchObject({ ok: false, status: 403 })

    actAs(teacher.token)
    const invalid = await saveCourse(null, {
      title: '',
      description: null,
      thumbnail: null,
      accessMode: 'all',
      selectedStudents: [],
      coHosts: [],
    })
    expect(invalid).toMatchObject({ ok: false, status: 400, fields: { title: expect.any(String) } })

    const created = (await saveCourse(null, {
      title: prefix + 'Course',
      description: null,
      thumbnail: null,
      accessMode: 'all',
      selectedStudents: [],
      coHosts: [],
    })) as Json
    expect(created.ok).toBe(true)
    courses.push(created.data.id)

    // Another teacher can't change or delete it
    actAs(other.token)
    expect(await deleteCourse(created.data.id)).toMatchObject({ ok: false })
    actAs(teacher.token)
    expect(await deleteCourse(created.data.id)).toEqual({ ok: true, data: null })
  })

  it('class status changes and deletes follow the Webinars rules', async () => {
    actAs(teacher.token)
    const saved = (await saveWebinar(null, {
      title: prefix + 'Algebra',
      description: null,
      topic: null,
      thumbnail: null,
      startTime: inHours(3),
      duration: 45,
      course: null,
      accessMode: 'all',
      selectedStudents: [],
      coHosts: [],
      features: { whiteboard: true, chat: true, autoRecording: false, attendance: false },
      status: 'draft',
    })) as Json
    expect(saved.ok).toBe(true)
    webinars.push(saved.data.id)
    const doc = await payload.findByID({
      collection: 'webinars',
      id: saved.data.id,
      overrideAccess: true,
      depth: 0,
    })
    expect(doc).toMatchObject({ host: teacher.user.id, status: 'draft' })

    actAs(other.token)
    expect(await setWebinarStatus(saved.data.id, 'scheduled')).toMatchObject({ ok: false })
    actAs(student.token)
    expect(await deleteWebinar(saved.data.id)).toMatchObject({ ok: false })

    actAs(teacher.token)
    expect(await setWebinarStatus(saved.data.id, 'scheduled')).toEqual({
      ok: true,
      data: { id: saved.data.id, status: 'scheduled' },
    })
    expect(await deleteWebinar(saved.data.id)).toEqual({ ok: true, data: null })
  })
})

describe('enrollments', () => {
  it('a student asks, the host approves, others cannot', async () => {
    const w = await makeClass('Enroll', teacher.user.id, { accessMode: 'enrollment' })
    actAs(student.token)
    const asked = (await requestEnrollment({ webinar: w.id })) as Json
    expect(asked.ok).toBe(true)
    // A student can't approve their own request
    expect(await setEnrollmentStatus(asked.data.id, 'approved')).toMatchObject({ ok: false })

    actAs(other.token)
    expect(await setEnrollmentStatus(asked.data.id, 'approved')).toMatchObject({ ok: false })

    actAs(teacher.token)
    expect(await setEnrollmentStatus(asked.data.id, 'approved')).toEqual({
      ok: true,
      data: { id: asked.data.id, status: 'approved' },
    })
    // Approved: the student can't withdraw it any more
    actAs(student.token)
    expect(await withdrawEnrollment(asked.data.id)).toMatchObject({ ok: false })
  })
})

describe('media', () => {
  it('teachers upload public thumbnails; students cannot upload', async () => {
    const form = () => {
      const f = new FormData()
      f.append('file', new File([PNG], 'dot.png', { type: 'image/png' }))
      f.append('alt', 'A dot')
      return f
    }
    actAs(student.token)
    expect(await uploadImage(form())).toMatchObject({ ok: false, status: 403 })

    actAs(teacher.token)
    const res = (await uploadImage(form())) as Json
    expect(res.ok).toBe(true)
    media.push(res.data.id)
    const doc = await payload.findByID({
      collection: 'media',
      id: res.data.id,
      overrideAccess: true,
      depth: 0,
    })
    expect(doc).toMatchObject({ alt: 'A dot', isPublic: true, owner: teacher.user.id })
  })

  it('only staff of the class can show a recording to students', async () => {
    const w = await makeClass('Recorded', teacher.user.id)
    const rec = await payload.create({
      collection: 'media',
      data: { alt: 'Recording', webinar: w.id } as never,
      file: { data: Buffer.from('video'), mimetype: 'video/mp4', name: `${prefix}r.mp4`, size: 5 },
      overrideAccess: true,
    })
    media.push(rec.id)
    actAs(student.token)
    expect(await setRecordingVisibility(rec.id, true)).toMatchObject({ ok: false })
    actAs(other.token)
    expect(await setRecordingVisibility(rec.id, true)).toMatchObject({ ok: false })
    actAs(teacher.token)
    expect(await setRecordingVisibility(rec.id, true)).toEqual({
      ok: true,
      data: { id: rec.id, showToStudents: true },
    })
  })
})

describe('live actions', () => {
  it('live status follows the class access rules', async () => {
    const w = await makeClass('Selected', teacher.user.id, {
      accessMode: 'selected',
      selectedStudents: [student.user.id],
    })
    expect(await getLiveStatus(await reqFor(student.user), w.id)).toEqual({
      ok: true,
      data: { status: 'scheduled', startTime: w.startTime, canJoin: false },
    })
    expect(await getLiveStatus(await reqFor(outsider.user), w.id)).toMatchObject({
      ok: false,
      status: 403,
    })
    expect(await getLiveStatus(await reqFor(student.user), 0)).toMatchObject({
      ok: false,
      status: 404,
    })
    actAs(outsider.token)
    expect(await liveStatus(w.id)).toMatchObject({ ok: false, status: 403 })
    actAs(student.token)
    expect(await liveStatus(w.id)).toMatchObject({ ok: true, data: { status: 'scheduled' } })
  })

  it('staff-only actions refuse students and keep codes like realtime_not_configured', async () => {
    const w = await makeClass('Start', teacher.user.id)
    expect(await startWebinar(await reqFor(student.user), w.id)).toMatchObject({
      ok: false,
      status: 403,
    })
    actAs(student.token)
    expect(await startClass(w.id)).toMatchObject({ ok: false, status: 403 })
    expect(await setStudentRemoval(w.id, outsider.user.id)).toMatchObject({
      ok: false,
      status: 403,
    })
    expect(await getRecording(w.id)).toMatchObject({ ok: false, status: 403 })

    actAs(teacher.token)
    expect(await startClass(w.id)).toMatchObject({
      ok: false,
      status: 503,
      code: 'realtime_not_configured',
    })
    expect(await getRecording(w.id)).toEqual({ ok: true, data: { recording: null } })
    // Remove a student and let them back in
    expect(await setStudentRemoval(w.id, outsider.user.id)).toMatchObject({
      ok: true,
      data: { removedStudents: [outsider.user.id] },
    })
    expect(await setStudentRemoval(w.id, outsider.user.id, { allow: true })).toMatchObject({
      ok: true,
      data: { removedStudents: [] },
    })
    // Teachers of the class can't be removed
    expect(await setStudentRemoval(w.id, teacher.user.id)).toMatchObject({
      ok: false,
      status: 409,
      code: 'staff',
    })
  })
})
