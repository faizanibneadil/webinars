import { getPayload, handleEndpoints, Payload } from 'payload'
import config from '@/payload.config'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { canAccessWebinar } from '@/utilities/canAccessWebinar'
import { canManageWebinar } from '@/utilities/canManageWebinar'
import { getAccessScope, scopeStats } from '@/utilities/getAccessScope'
import { webinarRights } from '@/utilities/webinarRights'
import { startRequest } from '@/lib/request'
import type { User } from '@/payload-types'

import { countQueries, installQueryCounter } from '../helpers/queryCount'
import { getMyEnrollments } from '@/utilities/getMyEnrollments'
import { findUpcomingClasses } from '@/utilities/findUpcomingClasses'
import { pickUpcoming } from '@/utilities/pickUpcoming'
import { findRecordings } from '@/utilities/findRecordings'
import { parseRelId } from '@/utilities/parseRelId'
import { getMyCourses } from '@/utilities/getMyCourses'
import { getMyWebinars } from '@/utilities/getMyWebinars'
import { listPopulate } from '@/utilities/listPopulate'
import { getPeople } from '@/utilities/getPeople'
import { countWaitingRequests } from '@/utilities/countWaitingRequests'
import { countTeacherRequests } from '@/utilities/countTeacherRequests'
import { upcomingSince } from '@/utilities/upcomingSince'
import { getUserFromHeaders } from '@/utilities/getUserFromHeaders'

// Performance budgets: D1 statements per page view, measured with the query counter in
// tests/helpers/queryCount.ts. Each flow repeats what the page and its layout run, sharing
// one request like a real render does (React `cache` in getRequest; startRequest here).

const BUDGET = { auth: 3, student: 15, teacher: 20, live: 10, manage: 20, thumbnail: 3 }

const prefix = `perf_${Date.now()}_`
let payload: Payload
const users: Record<'teacher' | 'student' | 'admin' | 'other', { id: number; token: string }> =
  {} as never
const cleanup: { collection: any; id: number }[] = []
const results: Record<string, number> = {}
let liveClass: any
let thumbName = ''

const headersFor = (who: keyof typeof users) =>
  new Headers({ Authorization: `JWT ${users[who].token}` })

/** Like getSessionUser + one shared request per page render */
const openPage = async (who: keyof typeof users) => {
  const user = (await getUserFromHeaders(payload, headersFor(who))) as User
  expect(user?.id).toBe(users[who].id)
  const req = await startRequest(user)
  return { user, req }
}

const measure = async (name: string, fn: () => Promise<unknown>) => {
  const before = scopeStats.builds
  const { count, sql } = await countQueries(fn)
  results[name] = count
  // PERF_SQL=1 prints every statement of each flow
  if (process.env.PERF_SQL) process.stdout.write(`\n--- ${name}\n${sql.join('\n')}\n`)
  return { count, sql, scopeBuilds: scopeStats.builds - before }
}

describe('D1 query budgets per page view', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    const make = async (key: keyof typeof users, role: string, teacherStatus: string) => {
      const u = await payload.create({
        collection: 'users',
        data: {
          username: `${prefix}${key}`,
          password: 'password123',
          name: `Perf ${key}`,
          role,
          teacherStatus,
        } as never,
        overrideAccess: true,
        context: { allowRoleChange: true },
      })
      cleanup.push({ collection: 'users', id: u.id })
      const { token } = await payload.login({
        collection: 'users',
        data: { username: u.username!, password: 'password123' },
      })
      users[key] = { id: u.id, token: token! }
    }
    await make('teacher', 'teacher', 'approved')
    await make('other', 'teacher', 'approved')
    await make('student', 'student', 'none')
    await make('admin', 'admin', 'none')

    const thumb = await payload.create({
      collection: 'media',
      data: { alt: 'thumb', isPublic: true } as never,
      file: { data: Buffer.from('GIF89a'), mimetype: 'image/gif', name: `${prefix}t.gif`, size: 6 },
      overrideAccess: true,
    })
    thumbName = thumb.filename!
    const course = await payload.create({
      collection: 'courses',
      data: {
        title: `${prefix}course`,
        accessMode: 'all',
        teacher: users.teacher.id,
        thumbnail: thumb.id,
      } as never,
      overrideAccess: true,
    })
    cleanup.push({ collection: 'courses', id: course.id })
    for (let i = 0; i < 12; i++) {
      const w = await payload.create({
        collection: 'webinars',
        data: {
          title: `${prefix}class ${i}`,
          startTime: new Date(Date.now() + (i + 1) * 3600_000).toISOString(),
          duration: 60,
          status: i === 0 ? 'live' : i === 11 ? 'draft' : 'scheduled',
          accessMode: i % 2 ? 'course' : 'all',
          course: i % 2 ? course.id : undefined,
          host: users.teacher.id,
          thumbnail: thumb.id,
        } as never,
        overrideAccess: true,
      })
      cleanup.unshift({ collection: 'webinars', id: w.id })
      if (i === 0) liveClass = w
    }
    // A class only for picked students (the student and nobody else), a class that needs
    // approval (the student asked), and a co-hosted class of another teacher
    const extra = [
      { accessMode: 'selected', selectedStudents: [users.student.id], host: users.teacher.id },
      { accessMode: 'enrollment', host: users.teacher.id },
      { accessMode: 'selected', host: users.other.id, coHosts: [users.teacher.id] },
    ]
    for (const [i, data] of extra.entries()) {
      const w = await payload.create({
        collection: 'webinars',
        data: {
          title: `${prefix}extra ${i}`,
          startTime: new Date(Date.now() + 30 * 3600_000).toISOString(),
          duration: 60,
          status: 'scheduled',
          ...data,
        } as never,
        overrideAccess: true,
      })
      cleanup.unshift({ collection: 'webinars', id: w.id })
      if (data.accessMode === 'enrollment') {
        const e = await payload.create({
          collection: 'enrollments',
          data: { student: users.student.id, webinar: w.id, status: 'pending' } as never,
          overrideAccess: true,
        })
        cleanup.unshift({ collection: 'enrollments', id: e.id })
      }
    }
    const rec = await payload.create({
      collection: 'media',
      data: { alt: 'rec', webinar: liveClass.id, showToStudents: true } as never,
      file: { data: Buffer.from('GIF89a'), mimetype: 'image/gif', name: `${prefix}r.gif`, size: 6 },
      overrideAccess: true,
    })
    cleanup.unshift({ collection: 'media', id: rec.id })
    // liveClass is open to all: its recordings are only for students who joined it
    const joined = await payload.create({
      collection: 'attendance',
      data: {
        student: users.student.id,
        webinar: liveClass.id,
        joinedAt: new Date().toISOString(),
      } as never,
      overrideAccess: true,
    })
    cleanup.unshift({ collection: 'attendance', id: joined.id })
    cleanup.push({ collection: 'media', id: thumb.id })
    installQueryCounter(payload)
  }, 120_000)

  afterAll(async () => {
    process.stdout.write(`\nD1 queries per page view: ${JSON.stringify(results)}\n`)
    for (const { collection, id } of cleanup) {
      await payload.delete({ collection, id, overrideAccess: true })
    }
  })

  it('auth (session lookup) stays within budget', async () => {
    const { count } = await measure('auth', () =>
      getUserFromHeaders(payload, headersFor('student')),
    )
    expect(count).toBeLessThanOrEqual(BUDGET.auth)
  })

  it('/student builds the scope once and stays within budget', async () => {
    const { count, scopeBuilds } = await measure('student', async () => {
      const { user } = await openPage('student')
      const [mine, classes, recordings] = await Promise.all([
        getMyEnrollments(payload, user),
        findUpcomingClasses(payload, user),
        findRecordings(payload, user, { limit: 4 }),
      ])
      const upcoming = pickUpcoming(classes, mine)
      expect(upcoming.length).toBe(12)
      expect(mine.docs.length).toBe(1)
      expect(recordings.length).toBe(1)
      await getPeople(upcoming[0] ? [parseRelId(upcoming[0].host)] : [])
    })
    expect(scopeBuilds).toBe(1)
    expect(count).toBeLessThanOrEqual(BUDGET.student)
  })

  it('/teacher builds the scope once and stays within budget', async () => {
    const { count, scopeBuilds } = await measure('teacher', async () => {
      const { user } = await openPage('teacher')
      await countWaitingRequests(user) // layout
      const [courses, active, drafts] = await Promise.all([
        getMyCourses(user),
        getMyWebinars(user, { extra: { status: { in: ['scheduled', 'live'] } } }),
        getMyWebinars(user, {
          extra: { status: { equals: 'draft' } },
          sort: '-updatedAt',
          limit: 5,
        }),
        countWaitingRequests(user),
      ])
      expect(courses.length).toBe(1)
      expect(active.length).toBe(14)
      expect(drafts.length).toBe(1)
    })
    expect(scopeBuilds).toBe(1)
    expect(count).toBeLessThanOrEqual(BUDGET.teacher)
  })

  it('/live/[id] stays within budget (student and teacher)', async () => {
    for (const who of ['student', 'teacher'] as const) {
      const { count } = await measure(`live_${who}`, async () => {
        const { user, req } = await openPage(who)
        const [webinar] = await Promise.all([
          payload.findByID({
            collection: 'webinars',
            id: liveClass.id,
            depth: 0,
            overrideAccess: true,
            req,
          }),
          getAccessScope(req, user),
        ])
        const rights = await webinarRights(req, webinar, user)
        expect(rights).toEqual({ manage: who === 'teacher', access: true })
      })
      expect(count).toBeLessThanOrEqual(BUDGET.live)
    }
  })

  it('/manage stays within budget', async () => {
    const { count } = await measure('manage', async () => {
      const { user, req } = await openPage('admin')
      await Promise.all([countTeacherRequests(user), countWaitingRequests(user)]) // layout
      const as = { req, overrideAccess: false } as const
      const since = upcomingSince()
      const [, live, upcoming] = await Promise.all([
        payload.find({
          collection: 'users',
          where: { teacherStatus: { equals: 'pending' } },
          sort: ['teacherRequestedAt', 'createdAt'],
          limit: 5,
          depth: 0,
          ...as,
        }),
        payload.find({
          collection: 'webinars',
          where: { status: { equals: 'live' } },
          sort: 'startTime',
          limit: 20,
          depth: 1,
          populate: listPopulate,
          ...as,
        }),
        payload.find({
          collection: 'webinars',
          where: {
            and: [{ status: { equals: 'scheduled' } }, { startTime: { greater_than: since } }],
          },
          sort: 'startTime',
          limit: 6,
          depth: 1,
          populate: listPopulate,
          ...as,
        }),
        payload.count({ collection: 'users', where: { role: { equals: 'student' } }, ...as }),
        payload.count({ collection: 'users', where: { role: { equals: 'teacher' } }, ...as }),
        payload.count({
          collection: 'webinars',
          where: {
            and: [{ status: { equals: 'scheduled' } }, { startTime: { greater_than: since } }],
          },
          ...as,
        }),
        payload.count({ collection: 'media', where: { webinar: { exists: true } }, ...as }),
        payload.count({
          collection: 'recording-imports',
          where: { status: { equals: 'failed' } },
          ...as,
        }),
      ])
      await getPeople([...live.docs, ...upcoming.docs].map((w) => parseRelId(w.host)))
    })
    expect(count).toBeLessThanOrEqual(BUDGET.manage)
  })

  it('a public thumbnail download skips the access scope', async () => {
    const { count, scopeBuilds } = await measure('thumbnail_student', async () => {
      const res = await handleEndpoints({
        config,
        request: new Request(`http://localhost:3000/api/media/file/${thumbName}`, {
          headers: headersFor('student'),
        }),
      })
      expect(res.status).toBe(200)
    })
    expect(scopeBuilds).toBe(0)
    // session lookup + file row lookup + Payload's own document lookup
    expect(count).toBeLessThanOrEqual(BUDGET.thumbnail + BUDGET.auth)
  })

  it('parallel access checks in one request share one scope build', async () => {
    const { user, req } = await openPage('student')
    const before = scopeStats.builds
    await Promise.all([
      canAccessWebinar(req, liveClass.id, user),
      canManageWebinar(req, liveClass.id, user),
      getAccessScope(req, user),
      payload.find({ collection: 'webinars', req, overrideAccess: false, limit: 1 }),
      payload.find({ collection: 'media', req, overrideAccess: false, limit: 1 }),
      payload.find({ collection: 'enrollments', req, overrideAccess: false, limit: 1 }),
    ])
    expect(scopeStats.builds - before).toBe(1)
    // A new request builds it again (roles may have changed in between)
    const next = await openPage('student')
    await getAccessScope(next.req, next.user)
    expect(scopeStats.builds - before).toBe(2)
  })

  it('webinarRights agrees with canManageWebinar / canAccessWebinar', async () => {
    const { docs } = await payload.find({
      collection: 'webinars',
      where: { title: { like: prefix } },
      depth: 0,
      overrideAccess: true,
      pagination: false,
    })
    for (const who of ['student', 'teacher', 'other'] as const) {
      const { user, req } = await openPage(who)
      for (const w of docs) {
        const rights = await webinarRights(req, w, user)
        expect(rights.manage, `${who} manage ${w.title}`).toBe(
          await canManageWebinar(req, w.id, user),
        )
        expect(rights.access, `${who} access ${w.title}`).toBe(
          await canAccessWebinar(req, w.id, user),
        )
      }
    }
  })
})
