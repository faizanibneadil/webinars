import { getPayload, handleEndpoints, Payload, type PayloadRequest } from 'payload'
import config from '@/payload.config'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { startRequest } from '@/lib/request'
import type { User } from '@/payload-types'
import { findRecordings } from '@/utilities/findRecordings'
import { missedOpenClass } from '@/utilities/missedOpenClass'
import { handleWebhookEvent } from '@/lib/realtimekit/webhook/handleWebhookEvent'

// Who may watch a class recording (media doc with `webinar` + showToStudents):
//   - staff (host, co-hosts, course staff, admins): always
//   - students, only with showToStudents on, and
//       open class (mode "all", or "course" whose course is open to all): only if they joined
//       class for specific students (selected / approved enrollment / restricted course): all
// Checked through every path: student data helper, REST list/by-id and the file URL.

let payload: Payload
const prefix = `recacc_${Date.now()}_`
const cleanup: { collection: any; id: number }[] = []
const track = <T extends { id: number }>(collection: string, doc: T) => {
  cleanup.push({ collection, id: doc.id })
  return doc
}

type Who = { user: User; token: string }
const people: Record<string, Who> = {}

const makeUser = async (key: string, role: string, teacherStatus = 'none') => {
  const u = await payload.create({
    collection: 'users',
    data: {
      username: `${prefix}${key}`,
      password: 'password123',
      name: `Rec ${key}`,
      role,
      teacherStatus,
    } as never,
    overrideAccess: true,
    context: { allowRoleChange: true },
  })
  track('users', u)
  const { token, user } = await payload.login({
    collection: 'users',
    data: { username: u.username!, password: 'password123' },
  })
  people[key] = { user: user as User, token: token! }
  return user as User
}

let meetingCounter = 0
const makeClass = (data: Record<string, unknown>) =>
  payload
    .create({
      collection: 'webinars',
      data: {
        title: `${prefix}class`,
        startTime: new Date(Date.now() - 2 * 3600_000).toISOString(),
        duration: 60,
        status: 'ended',
        host: people.teacher.user.id,
        meetingId: `${prefix}meeting-${++meetingCounter}`,
        ...data,
      } as never,
      overrideAccess: true,
      context: { skipRealtimeMeetingHook: true },
    })
    .then((w) => track('webinars', w))

const makeRecording = (webinar: number, showToStudents = true) =>
  payload
    .create({
      collection: 'media',
      data: {
        alt: `${prefix}rec`,
        webinar,
        showToStudents,
        owner: people.teacher.user.id,
      } as never,
      file: {
        data: Buffer.from('fake video bytes'),
        mimetype: 'video/mp4',
        name: `${prefix}${webinar}-${showToStudents}-${Math.random().toString(36).slice(2)}.mp4`,
        size: 16,
      },
      overrideAccess: true,
    })
    .then((m) => track('media', m))

const attend = (student: string, webinar: number) =>
  payload
    .create({
      collection: 'attendance',
      data: {
        student: people[student].user.id,
        webinar,
        joinedAt: new Date().toISOString(),
      } as never,
      overrideAccess: true,
    })
    .then((a) => track('attendance', a))

const api = (who: string, path: string) =>
  handleEndpoints({
    config,
    request: new Request(`http://localhost:3000/api${path}`, {
      headers: { Authorization: `JWT ${people[who].token}` },
    }),
  })

/** Can `who` see/play the recording through every path? (all paths must agree) */
const canWatch = async (
  who: string,
  media: { id: number; filename?: string | null; showToStudents?: boolean | null },
) => {
  // Fresh user + request per check (one page view), like a real render
  const user = (await payload.findByID({
    collection: 'users',
    id: people[who].user.id,
    overrideAccess: true,
  })) as User
  await startRequest(user)
  const viaHelper = (await findRecordings(payload, user, { id: media.id })).length === 1
  const byId = await api(who, `/media/${media.id}?depth=0`)
  const list = (await (
    await api(who, `/media?depth=0&limit=100&where[id][equals]=${media.id}`)
  ).json()) as { docs: { id: number }[] }
  const file = await api(who, `/media/file/${media.filename}`)
  const viaRest = byId.status === 200
  const viaList = list.docs.some((d) => d.id === media.id)
  const viaFile = file.status === 200
  if (viaFile) await file.arrayBuffer()
  // A range request (video seeking) goes through the same access check
  const ranged = await handleEndpoints({
    config,
    request: new Request(`http://localhost:3000/api/media/file/${media.filename}`, {
      headers: { Authorization: `JWT ${people[who].token}`, Range: 'bytes=0-3' },
    }),
  })
  const viaRange = ranged.status === 200 || ranged.status === 206
  if (viaRange) await ranged.arrayBuffer()
  // The student pages only list shared recordings (staff see the others on teacher pages)
  expect({ viaHelper, viaList, viaFile, viaRange }).toEqual({
    viaHelper: media.showToStudents ? viaRest : false,
    viaList: viaRest,
    viaFile: viaRest,
    viaRange: viaRest,
  })
  if (!viaFile) expect([403, 404]).toContain(file.status)
  return viaRest
}

describe('class recordings: who may watch', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await makeUser('teacher', 'teacher', 'approved')
    await makeUser('cohost', 'teacher', 'approved')
    await makeUser('admin', 'admin')
    await makeUser('attendee', 'student')
    await makeUser('absent', 'student')
    await makeUser('picked', 'student')
    await makeUser('enrolled', 'student')
    await makeUser('pending', 'student')
  }, 120_000)

  afterAll(async () => {
    for (const { collection, id } of cleanup.reverse()) {
      await payload.delete({ collection, id, overrideAccess: true }).catch(() => {})
    }
  })

  it('open class (mode all): only students who joined', async () => {
    const w = await makeClass({ accessMode: 'all', coHosts: [people.cohost.user.id] })
    const rec = await makeRecording(w.id)
    await attend('attendee', w.id)
    expect(await canWatch('attendee', rec)).toBe(true)
    expect(await canWatch('absent', rec)).toBe(false)
    // Staff keep full access without joining
    expect(await canWatch('teacher', rec)).toBe(true)
    expect(await canWatch('cohost', rec)).toBe(true)
    expect(await canWatch('admin', rec)).toBe(true)
    // The class page explains why
    const absent = people.absent.user
    await startRequest(absent)
    expect(await missedOpenClass(absent, w)).toBe(true)
    const attendee = people.attendee.user
    await startRequest(attendee)
    expect(await missedOpenClass(attendee, w)).toBe(false)
  }, 60_000)

  it('showToStudents off: no student, even one who joined; staff still yes', async () => {
    const w = await makeClass({ accessMode: 'all' })
    const rec = await makeRecording(w.id, false)
    await attend('attendee', w.id)
    expect(await canWatch('attendee', rec)).toBe(false)
    expect(await canWatch('teacher', rec)).toBe(true)
    expect(await canWatch('admin', rec)).toBe(true)

    const picked = await makeClass({
      accessMode: 'selected',
      selectedStudents: [people.picked.user.id],
    })
    const hidden = await makeRecording(picked.id, false)
    expect(await canWatch('picked', hidden)).toBe(false)
    expect(await canWatch('teacher', hidden)).toBe(true)
  }, 60_000)

  it('selected class: every picked student, even absent; nobody else', async () => {
    const w = await makeClass({
      accessMode: 'selected',
      selectedStudents: [people.picked.user.id],
    })
    const rec = await makeRecording(w.id)
    expect(await canWatch('picked', rec)).toBe(true)
    expect(await canWatch('absent', rec)).toBe(false)
    // Joining does not give access to a class one was not picked for
    await attend('attendee', w.id)
    expect(await canWatch('attendee', rec)).toBe(false)
  }, 60_000)

  it('enrollment class: approved student even if absent; pending no', async () => {
    const w = await makeClass({ accessMode: 'enrollment' })
    const rec = await makeRecording(w.id)
    for (const [who, status] of [
      ['enrolled', 'approved'],
      ['pending', 'pending'],
    ] as const) {
      await payload
        .create({
          collection: 'enrollments',
          data: { student: people[who].user.id, webinar: w.id, status } as never,
          overrideAccess: true,
        })
        .then((e) => track('enrollments', e))
    }
    expect(await canWatch('enrolled', rec)).toBe(true)
    expect(await canWatch('pending', rec)).toBe(false)
    expect(await canWatch('absent', rec)).toBe(false)
  }, 60_000)

  it('course classes: open course needs attendance, approval course does not', async () => {
    const openCourse = track(
      'courses',
      await payload.create({
        collection: 'courses',
        data: {
          title: `${prefix}open`,
          accessMode: 'all',
          teacher: people.cohost.user.id,
        } as never,
        overrideAccess: true,
      }),
    )
    const openClass = await makeClass({ accessMode: 'course', course: openCourse.id })
    const openRec = await makeRecording(openClass.id)
    await attend('attendee', openClass.id)
    expect(await canWatch('attendee', openRec)).toBe(true)
    expect(await canWatch('absent', openRec)).toBe(false)
    // Course staff (teacher of the course, not the class host) keep access
    expect(await canWatch('cohost', openRec)).toBe(true)

    const approvalCourse = track(
      'courses',
      await payload.create({
        collection: 'courses',
        data: {
          title: `${prefix}approval`,
          accessMode: 'enrollment',
          teacher: people.teacher.user.id,
        } as never,
        overrideAccess: true,
      }),
    )
    await payload
      .create({
        collection: 'enrollments',
        data: {
          student: people.enrolled.user.id,
          course: approvalCourse.id,
          status: 'approved',
        } as never,
        overrideAccess: true,
      })
      .then((e) => track('enrollments', e))
    const approvalClass = await makeClass({ accessMode: 'course', course: approvalCourse.id })
    const approvalRec = await makeRecording(approvalClass.id)
    expect(await canWatch('enrolled', approvalRec)).toBe(true)
    expect(await canWatch('absent', approvalRec)).toBe(false)
  }, 60_000)

  it('attendance toggle off still records real joins; a token alone does not count', async () => {
    const w = await makeClass({ accessMode: 'all', features: { attendance: false } })
    const rec = await makeRecording(w.id)
    // Token issued (stored participant), but the student never joined the room
    await payload
      .create({
        collection: 'realtime-participants',
        data: {
          key: `${w.id}:${people.absent.user.id}`,
          webinarId: w.id,
          userId: people.absent.user.id,
          meetingId: w.meetingId!,
          participantId: `${prefix}p-absent`,
          preset: 'webinar_viewer',
        } as never,
        overrideAccess: true,
      })
      .then((p) => track('realtime-participants', p))
    expect(await canWatch('absent', rec)).toBe(false)

    const req = { payload, context: {} } as unknown as PayloadRequest
    const joined = {
      event: 'meeting.participantJoined',
      meeting: { id: w.meetingId! },
      participant: {
        peerId: `${prefix}peer-${w.id}`,
        customParticipantId: String(people.attendee.user.id),
        joinedAt: new Date().toISOString(),
      },
    }
    expect(await handleWebhookEvent(req, joined)).toBe('joined')
    const rows = await payload.find({
      collection: 'attendance',
      where: { webinar: { equals: w.id } },
      overrideAccess: true,
      depth: 0,
    })
    expect(rows.docs.map((r) => r.student)).toEqual([people.attendee.user.id])
    for (const r of rows.docs) track('attendance', r)
    expect(await canWatch('attendee', rec)).toBe(true)

    // Without the raw D1 binding (Payload path) the join is recorded too
    const custom = payload.config.custom as { d1?: unknown }
    const d1 = custom.d1
    custom.d1 = undefined
    try {
      const again = {
        ...joined,
        participant: {
          ...joined.participant,
          peerId: `${prefix}peer2-${w.id}`,
          customParticipantId: String(people.picked.user.id),
        },
      }
      expect(await handleWebhookEvent(req, again)).toBe('joined')
    } finally {
      custom.d1 = d1
    }
    expect(await canWatch('picked', rec)).toBe(true)

    // The class does not track attendance: the join rows stay hidden from students and staff
    const asStudent = await api('attendee', `/attendance?where[webinar][equals]=${w.id}`)
    expect(((await asStudent.json()) as { docs: unknown[] }).docs).toHaveLength(0)
    const asTeacher = await api('teacher', `/attendance?where[webinar][equals]=${w.id}`)
    expect(((await asTeacher.json()) as { docs: unknown[] }).docs).toHaveLength(0)
  }, 60_000)
})
