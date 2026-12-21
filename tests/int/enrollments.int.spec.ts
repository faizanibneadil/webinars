import { getPayload, Payload } from 'payload'
import config from '@/payload.config'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { mediaCacheHeaders } from '@/collections/Media/utilities/mediaCacheHeaders'
import { formatSeconds } from '@/utilities/formatSeconds'
import { searchWhere } from '@/utilities/searchWhere'
import { matchesSearch } from '@/utilities/matchesSearch'
import { findClasses } from '@/utilities/findClasses'

// Enrollment delete rules, no duplicate enrollments, no requests for
// finished classes, literal search, recording length text, cache headers on files.

let payload: Payload
const prefix = `t6qa_${Date.now()}_`
const users: number[] = []
const cleanup: { collection: any; id: number }[] = []

const makeUser = async (name: string, role: 'teacher' | 'student') => {
  const doc = await payload.create({
    collection: 'users',
    data: {
      username: (prefix + name).toLowerCase(),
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

const ask = (student: any, data: Record<string, unknown>) =>
  payload.create({
    collection: 'enrollments',
    data: data as any,
    user: student,
    overrideAccess: false,
  })

const enrollmentsOf = async (student: any, where: Record<string, unknown>) =>
  (
    await payload.find({
      collection: 'enrollments',
      where: { and: [{ student: { equals: student.id } }, where] } as any,
      overrideAccess: true,
    })
  ).docs

describe('enrollments, search, recording files', () => {
  let teacher: any, s1: any, s2: any, s3: any
  let enrollClass: any, enrollClass2: any, endedEnroll: any, cancelledEnroll: any
  let course: any, percentClass: any, underscoreClass: any

  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    teacher = await makeUser('teacher', 'teacher')
    s1 = await makeUser('s1', 'student')
    s2 = await makeUser('s2', 'student')
    s3 = await makeUser('s3', 'student')
    const mk = (data: Record<string, unknown>) =>
      payload
        .create({
          collection: 'webinars',
          data: {
            duration: 60,
            startTime: inHours(2),
            status: 'scheduled',
            accessMode: 'enrollment',
            host: teacher.id,
            ...data,
          } as any,
          overrideAccess: true,
        })
        .then((d) => track('webinars', d))
    enrollClass = await mk({ title: `${prefix}Enroll A` })
    enrollClass2 = await mk({ title: `${prefix}Enroll B` })
    endedEnroll = await mk({
      title: `${prefix}Ended`,
      status: 'ended',
      startTime: inHours(-3),
    })
    cancelledEnroll = await mk({
      title: `${prefix}Cancelled`,
      status: 'cancelled',
    })
    percentClass = await mk({
      title: `${prefix}Get 50% faster`,
      accessMode: 'all',
    })
    underscoreClass = await mk({
      title: `${prefix}snake a_b case`,
      accessMode: 'all',
    })
    course = track(
      'courses',
      await payload.create({
        collection: 'courses',
        data: {
          title: `${prefix}Course`,
          accessMode: 'enrollment',
          teacher: teacher.id,
        } as any,
        overrideAccess: true,
      }),
    )
  })

  afterAll(async () => {
    for (const id of users) {
      await payload
        .delete({
          collection: 'enrollments',
          where: { student: { equals: id } },
          overrideAccess: true,
        })
        .catch(() => {})
    }
    for (const c of cleanup.reverse()) {
      await payload
        .delete({ collection: c.collection, id: c.id, overrideAccess: true })
        .catch(() => {})
    }
    for (const id of users) {
      await payload.delete({ collection: 'users', id, overrideAccess: true }).catch(() => {})
    }
  })

  it('a student can take back a pending request, but not a rejected (or approved) one', async () => {
    const pending = await ask(s1, { webinar: enrollClass.id })
    await payload.delete({
      collection: 'enrollments',
      id: pending.id,
      user: s1,
      overrideAccess: false,
    })
    expect(await enrollmentsOf(s1, { webinar: { equals: enrollClass.id } })).toHaveLength(0)

    const again = await ask(s1, { webinar: enrollClass.id })
    await payload.update({
      collection: 'enrollments',
      id: again.id,
      data: { status: 'rejected' },
      user: teacher,
      overrideAccess: false,
    })
    await expect(
      payload.delete({
        collection: 'enrollments',
        id: again.id,
        user: s1,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    // Still rejected, and asking again is refused
    const [row] = await enrollmentsOf(s1, {
      webinar: { equals: enrollClass.id },
    })
    expect(row.status).toBe('rejected')
    await expect(ask(s1, { webinar: enrollClass.id })).rejects.toThrow()

    // Approved: also the teacher's to undo
    await payload.update({
      collection: 'enrollments',
      id: again.id,
      data: { status: 'approved' },
      user: teacher,
      overrideAccess: false,
    })
    await expect(
      payload.delete({
        collection: 'enrollments',
        id: again.id,
        user: s1,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // The teacher can still remove it
    await payload.delete({
      collection: 'enrollments',
      id: again.id,
      user: teacher,
      overrideAccess: false,
    })
    expect(await enrollmentsOf(s1, { webinar: { equals: enrollClass.id } })).toHaveLength(0)
  })

  it('parallel requests make exactly one enrollment (class and course)', async () => {
    const classTries = await Promise.allSettled(
      Array.from({ length: 8 }, () => ask(s2, { webinar: enrollClass2.id })),
    )
    expect(classTries.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(await enrollmentsOf(s2, { webinar: { equals: enrollClass2.id } })).toHaveLength(1)
    // Failures are clean validation errors (400), not server errors
    for (const r of classTries) {
      if (r.status === 'rejected') expect((r.reason as any).status).toBe(400)
    }

    const courseTries = await Promise.allSettled(
      Array.from({ length: 8 }, () => ask(s2, { course: course.id })),
    )
    expect(courseTries.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(await enrollmentsOf(s2, { course: { equals: course.id } })).toHaveLength(1)
  })

  it('the database itself refuses a duplicate, even past the hook check', async () => {
    const data = {
      student: s3.id,
      webinar: enrollClass2.id,
      status: 'pending',
    }
    const first = await payload.db.create({
      collection: 'enrollments',
      data,
      req: {} as any,
    })
    expect(first.id).toBeTruthy()
    await expect(
      payload.db.create({ collection: 'enrollments', data, req: {} as any }),
    ).rejects.toThrow()
    // One class row and one course row for the same student do not clash
    await payload.db.create({
      collection: 'enrollments',
      data: { student: s3.id, course: course.id, status: 'pending' },
      req: {} as any,
    })
    expect(await enrollmentsOf(s3, {})).toHaveLength(2)
  })

  it('no new requests for ended or cancelled classes', async () => {
    for (const w of [endedEnroll, cancelledEnroll]) {
      const err: any = await ask(s3, { webinar: w.id }).catch((e) => e)
      expect(err.status).toBe(400)
      expect(err.data.errors[0].message).toMatch(/not open for enrollment/)
    }
    expect(
      await enrollmentsOf(s3, {
        webinar: { in: [endedEnroll.id, cancelledEnroll.id] },
      }),
    ).toHaveLength(0)
  })

  it('% and _ in a search are plain text, not wildcards', async () => {
    const search = async (q: string) =>
      (
        await findClasses(payload, s1, {
          where: searchWhere(`${prefix} ${q}`, ['title']),
        })
      )
        .filter((w) => matchesSearch(w, `${prefix} ${q}`, ['title']))
        .map((w) => w.id)

    // "%" used to match every class; now only the one with a real "%" in its title
    expect(await search('%')).toEqual([percentClass.id])
    expect(await search('Get 50%')).toEqual([percentClass.id])
    expect(await search('a_b')).toEqual([underscoreClass.id])
    expect(await search('snake axb')).toEqual([])

    expect(matchesSearch({ title: 'Get 50% faster' }, '50%', ['title'])).toBe(true)
    expect(matchesSearch({ title: 'Get 500 faster' }, '50%', ['title'])).toBe(false)
    expect(matchesSearch({ title: 'anything' }, '   ', ['title'])).toBe(true)
    expect(searchWhere('%', ['title'])).not.toBeNull()
    expect(searchWhere('  ', ['title'])).toBeNull()
  })

  it('recording length shows seconds under a minute', () => {
    expect(formatSeconds(6)).toBe('6 sec')
    expect(formatSeconds(59.6)).toBe('60 sec')
    expect(formatSeconds(60)).toBe('1 min')
    expect(formatSeconds(12 * 60 + 20)).toBe('12 min')
    expect(formatSeconds(3600)).toBe('1 h')
    expect(formatSeconds(3600 + 5 * 60)).toBe('1 h 5 min')
    expect(formatSeconds(0)).toBeNull()
    expect(formatSeconds(null)).toBeNull()
  })

  it('protected files are never cached, public images may be', async () => {
    const run = (doc: unknown) => {
      const headers = new Headers()
      const res = mediaCacheHeaders({} as any, { doc, headers, params: {} } as any)
      expect(res).toBeUndefined() // lets the R2 handler serve the file
      return headers.get('Cache-Control')
    }
    expect(run({ isPublic: false, webinar: 1 })).toBe('private, no-store')
    expect(run(undefined)).toBe('private, no-store')
    expect(run({ isPublic: true })).toBe('public, max-age=3600')

    // It runs before the storage handler, which copies these headers into its response
    const handlers = (payload.collections.media.config.upload as any).handlers as unknown[]
    expect(handlers[0]).toBe(mediaCacheHeaders)
    expect(handlers.length).toBeGreaterThan(1)
  })
})
