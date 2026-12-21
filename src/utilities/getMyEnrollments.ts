import type { Payload } from 'payload'

import type { Enrollment, User } from '@/payload-types'
import { asUser } from './asUser'
import { parseRelId } from './parseRelId'

export type EnrollStatus = 'pending' | 'approved' | 'rejected'

export type EnrollState = { id: number; status: EnrollStatus }

export type MyEnrollments = {
  webinars: Map<number, EnrollState>
  courses: Map<number, EnrollState>
  docs: Enrollment[]
}

/** All of the student's own enrollment requests (any status), newest first. */
export const getMyEnrollments = async (payload: Payload, user: User): Promise<MyEnrollments> => {
  const res = await payload.find({
    collection: 'enrollments',
    where: { student: { equals: user.id } },
    sort: '-createdAt',
    limit: 500,
    depth: 1,
    pagination: false,
    // Pages only show the title (and a class's status) of what was asked for
    select: { student: true, webinar: true, course: true, status: true, createdAt: true },
    populate: { webinars: { title: true, status: true }, courses: { title: true } },
    ...(await asUser(user)),
  })
  const webinars = new Map<number, EnrollState>()
  const courses = new Map<number, EnrollState>()
  for (const e of res.docs) {
    const state = { id: e.id, status: e.status as EnrollStatus }
    const w = parseRelId(e.webinar)
    const c = parseRelId(e.course)
    if (w) webinars.set(w, state)
    if (c) courses.set(c, state)
  }
  return { webinars, courses, docs: res.docs as Enrollment[] }
}
