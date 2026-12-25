import { getPayload, handleEndpoints, Payload, type Where } from 'payload'
import config from '@/payload.config'
import { recordingLabel } from '@/collections/Webinars/components/ClassControls/recordingLabel'
import { recordingStartError } from '@/collections/Webinars/components/ClassControls/recordingStartError'
import { isUpcoming } from '@/utilities/isUpcoming'
import { pastWhere } from '@/utilities/pastWhere'
import { upcomingWhere } from '@/utilities/upcomingWhere'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// Rules behind the teacher dashboard forms: picked students, durations, uploads.

let payload: Payload
const prefix = `qa5_${Date.now()}_`
const users: number[] = []
const cleanup: { collection: any; id: number }[] = []

const makeUser = async (name: string, role: 'admin' | 'teacher' | 'student') => {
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

const as = (user: any) => ({ user, overrideAccess: false as const })
const track = <T extends { id: number }>(collection: string, doc: T): T => {
  cleanup.push({ collection, id: doc.id })
  return doc
}
const soon = () => new Date(Date.now() + 3600_000).toISOString()

/** Runs fn, expects a 400 ValidationError and returns its field paths */
const fieldErrors = async (fn: () => Promise<unknown>): Promise<string[]> => {
  try {
    await fn()
  } catch (err: any) {
    expect(err.status).toBe(400)
    return (err.data?.errors ?? []).map((e: any) => e.path)
  }
  throw new Error('expected a validation error')
}

const image = (name: string, size: number) => ({
  data: Buffer.alloc(size, 1),
  mimetype: 'image/png',
  name: `${prefix}${name}.png`,
  size,
})

describe('teacher class and course rules', () => {
  let admin: any, teacher: any, other: any, s1: any, s2: any

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    admin = await makeUser('admin', 'admin')
    teacher = await makeUser('teacher', 'teacher')
    other = await makeUser('other', 'teacher')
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
  }, 120_000)

  const webinar = (data: Record<string, unknown>, user = teacher) =>
    payload
      .create({
        collection: 'webinars',
        data: {
          title: 'Class',
          startTime: soon(),
          status: 'scheduled',
          ...data,
        } as any,
        ...as(user),
      })
      .then((d) => track('webinars', d))

  it('a bad selected-student id is a 400 and nothing is written', async () => {
    const w = await webinar({
      accessMode: 'selected',
      selectedStudents: [s1.id],
    })
    const paths = await fieldErrors(() =>
      payload.update({
        collection: 'webinars',
        id: w.id,
        data: { title: 'Renamed', selectedStudents: [s2.id, 999_999] } as any,
        ...as(teacher),
      }),
    )
    expect(paths).toEqual(['selectedStudents'])
    const after = await payload.findByID({
      collection: 'webinars',
      id: w.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(after.title).toBe('Class')
    expect(after.selectedStudents).toEqual([s1.id])
  })

  it('only students can be selected students (webinars and courses)', async () => {
    expect(
      await fieldErrors(() =>
        webinar({
          accessMode: 'selected',
          selectedStudents: [s1.id, other.id],
        }),
      ),
    ).toEqual(['selectedStudents'])
    expect(
      await fieldErrors(() =>
        payload.create({
          collection: 'courses',
          data: {
            title: 'C',
            accessMode: 'selected',
            selectedStudents: [admin.id],
          } as any,
          ...as(teacher),
        }),
      ),
    ).toEqual(['selectedStudents'])
    const ok = await webinar({
      accessMode: 'selected',
      selectedStudents: [s1.id, s1.id, s2.id],
    })
    expect(ok.selectedStudents).toHaveLength(2)
  })

  it('whole-minute durations and future start times only', async () => {
    expect(await fieldErrors(() => webinar({ duration: 12.5 }))).toEqual(['duration'])
    expect(await fieldErrors(() => webinar({ startTime: '2020-01-01T09:00:00.000Z' }))).toEqual([
      'startTime',
    ])
    // A few minutes ago is fine (slow form), and so are past classes saved as ended/cancelled
    await webinar({ startTime: new Date(Date.now() - 60_000).toISOString() })
    await webinar({
      startTime: '2020-01-01T09:00:00.000Z',
      status: 'cancelled',
    })
    // Admins may back-date
    await webinar({ startTime: '2020-01-01T09:00:00.000Z' }, admin)

    // Editing other fields of a class whose time has passed still works
    const old = track(
      'webinars',
      await payload.create({
        collection: 'webinars',
        data: {
          title: 'Old',
          startTime: '2020-01-01T09:00:00.000Z',
          status: 'scheduled',
          host: teacher.id,
        } as any,
        overrideAccess: true,
      }),
    )
    const renamed = await payload.update({
      collection: 'webinars',
      id: old.id,
      data: { title: 'Still editable', startTime: old.startTime } as any,
      ...as(teacher),
    })
    expect(renamed.title).toBe('Still editable')
  })

  it('a draft or cancelled class whose time went by needs a new time before it is scheduled', async () => {
    const past = '2020-01-01T09:00:00.000Z'
    for (const status of ['draft', 'cancelled'] as const) {
      const w = track(
        'webinars',
        await payload.create({
          collection: 'webinars',
          data: { title: 'Old draft', startTime: past, status, host: teacher.id } as any,
          overrideAccess: true,
        }),
      )
      const save = (data: object) =>
        payload.update({ collection: 'webinars', id: w.id, data: data as any, ...as(teacher) })
      expect(await fieldErrors(() => save({ status: 'scheduled' }))).toEqual(['startTime'])
      expect(await fieldErrors(() => save({ status: 'scheduled', startTime: past }))).toEqual([
        'startTime',
      ])
      expect((await save({ status: 'draft', title: 'Renamed' })).title).toBe('Renamed')
      expect((await save({ status: 'scheduled', startTime: soon() })).status).toBe('scheduled')
    }
  })

  it('a class nobody started moves from Upcoming to Past', async () => {
    const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString()
    const make = async (status: string, startTime: string, duration = 60) =>
      track(
        'webinars',
        await payload.create({
          collection: 'webinars',
          data: { title: `${prefix}tab`, startTime, duration, status, host: other.id } as any,
          overrideAccess: true,
        }),
      ).id
    const coming = [
      await make('scheduled', hoursAgo(-1)),
      await make('scheduled', hoursAgo(2)),
      // Long class: past the 6 hours since its start, but not since its end
      await make('scheduled', hoursAgo(10), 600),
      await make('live', hoursAgo(48)),
    ]
    const past = [await make('scheduled', hoursAgo(8)), await make('ended', hoursAgo(1))]
    const find = async (where: Where) =>
      (
        await payload.find({
          collection: 'webinars',
          where: { and: [{ title: { equals: `${prefix}tab` } }, where] },
          sort: 'id',
          overrideAccess: true,
        })
      ).docs
    const ids = (docs: { id: number }[]) => docs.map((w) => w.id)
    expect(ids((await find(upcomingWhere())).filter(isUpcoming))).toEqual(coming)
    expect(ids((await find(pastWhere())).filter((w) => !isUpcoming(w)))).toEqual(past)
  })

  it('the class page can stop a recording that is still starting', () => {
    const label = (status: string) => recordingLabel({ id: 'r', status })
    expect(label('INVOKED')).toMatchObject({ running: true, title: 'Recording is starting' })
    expect(label('RECORDING')).toMatchObject({ running: true, title: 'Recording is on' })
    expect(label('UPLOADING')).toMatchObject({ running: false, title: 'Recording is off' })
    expect(recordingLabel(null).running).toBe(false)
  })

  it('the class page warns when a starting recording never began', () => {
    const warning = (status: string) => recordingStartError({ id: 'r', status })
    expect(recordingStartError(null)).toMatch(/did not start/)
    expect(warning('ERRORED')).toMatch(/did not start/)
    expect(warning('RECORDING')).toBeNull()
    // Began and was stopped by someone else before the next check
    expect(warning('UPLOADING')).toBeNull()
  })

  it('waiting-request count leaves out the teacher’s own student requests', async () => {
    const { countWaitingRequests } = await import('@/utilities/countWaitingRequests')
    const mine = await webinar({ accessMode: 'enrollment' })
    const theirs = await webinar({ accessMode: 'enrollment' }, other)
    const before = await countWaitingRequests(teacher)
    // The teacher asks to join another teacher's class: not a request for them to approve
    track(
      'enrollments',
      await payload.create({
        collection: 'enrollments',
        data: {
          student: teacher.id,
          webinar: theirs.id,
          status: 'pending',
        } as any,
        overrideAccess: true,
      }),
    )
    expect(await countWaitingRequests(teacher)).toBe(before)
    track(
      'enrollments',
      await payload.create({
        collection: 'enrollments',
        data: { student: s1.id, webinar: mine.id, status: 'pending' } as any,
        overrideAccess: true,
      }),
    )
    expect(await countWaitingRequests(teacher)).toBe(before + 1)
  })

  it('people search never lists admins and honours exclude', async () => {
    const { token } = await payload.login({
      collection: 'users',
      data: { username: teacher.username, password: 'secret123' },
    })
    const call = async (path: string) =>
      (
        await handleEndpoints({
          config,
          request: new Request(`http://localhost:3000/api${path}`, {
            headers: { Authorization: `JWT ${token}` },
          }),
        })
      ).json() as Promise<{ docs: { id: number }[] }>

    const teachers = (await call(`/directory/users?kind=teacher&q=${prefix}`)).docs.map((d) => d.id)
    expect(teachers.sort()).toEqual([teacher.id, other.id].sort())

    const byIds = (await call(`/directory/users?ids=${admin.id},${s1.id},${other.id}`)).docs
    expect(byIds.map((d) => d.id).sort()).toEqual([s1.id, other.id].sort())

    const students = (
      await call(`/directory/users?kind=student&q=${prefix}&exclude=${s1.id}`)
    ).docs.map((d) => d.id)
    expect(students).toEqual([s2.id])
  })

  it('uploads over 5 MB are refused for teachers', async () => {
    const paths = await fieldErrors(() =>
      payload.create({
        collection: 'media',
        data: { alt: 'big' } as any,
        file: image('big', 5 * 1024 * 1024 + 1),
        ...as(teacher),
      }),
    )
    expect(paths).toEqual(['file'])
  })

  it('a replaced thumbnail is deleted when nothing else uses it', async () => {
    const upload = (name: string) =>
      payload
        .create({
          collection: 'media',
          data: { alt: name, isPublic: true } as any,
          file: image(name, 100),
          ...as(teacher),
        })
        .then((d) => track('media', d))
    const a = await upload('a')
    const b = await upload('b')
    const shared = await upload('shared')
    const w = await webinar({ thumbnail: a.id })
    const w2 = await webinar({ thumbnail: shared.id })
    const course = track(
      'courses',
      await payload.create({
        collection: 'courses',
        data: { title: 'C', accessMode: 'all', thumbnail: shared.id } as any,
        ...as(teacher),
      }),
    )

    await payload.update({
      collection: 'webinars',
      id: w.id,
      data: { thumbnail: b.id },
      ...as(teacher),
    })
    const gone = await payload
      .findByID({ collection: 'media', id: a.id, overrideAccess: true })
      .catch((): null => null)
    expect(gone).toBeNull()

    // Still used by the course: kept
    await payload.update({
      collection: 'webinars',
      id: w2.id,
      data: { thumbnail: b.id },
      ...as(teacher),
    })
    const kept = await payload.findByID({
      collection: 'media',
      id: shared.id,
      overrideAccess: true,
    })
    expect(kept.id).toBe(shared.id)
    expect(course.id).toBeTruthy()
  })
})
