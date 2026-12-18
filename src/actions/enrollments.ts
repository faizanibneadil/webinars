'use server'

import { type ActionResult, fail, ok } from '@/lib/actionResult'
import type { Enrollment } from '@/payload-types'

import { runAction, validId } from './context'

type Status = Enrollment['status']
const STATUSES: Status[] = ['pending', 'approved', 'rejected']

/** A student asks to join a course or a class (the Enrollments hook keeps it pending). */
export async function requestEnrollment(
  target: { course: number } | { webinar: number },
): Promise<ActionResult<{ id: number }>> {
  return runAction(async (req) => {
    const course =
      'course' in (target ?? {}) ? validId((target as { course: number }).course) : null
    const webinar =
      'webinar' in (target ?? {}) ? validId((target as { webinar: number }).webinar) : null
    if (!course && !webinar) return fail(400, 'Pick a course or a class.')
    const doc = await req.payload.create({
      collection: 'enrollments',
      data: (course ? { course } : { webinar }) as Enrollment,
      depth: 0,
      overrideAccess: false,
      user: req.user,
      req,
    })
    return ok({ id: doc.id })
  })
}

/** A student takes back a waiting request (or staff/admin delete one). */
export async function withdrawEnrollment(id: number): Promise<ActionResult<null>> {
  return runAction(async (req) => {
    const enrollmentId = validId(id)
    if (!enrollmentId) return fail(404, 'Not Found')
    await req.payload.delete({
      collection: 'enrollments',
      id: enrollmentId,
      depth: 0,
      overrideAccess: false,
      user: req.user,
      req,
    })
    return ok(null)
  })
}

/** Staff: approve, reject or reset a request. */
export async function setEnrollmentStatus(
  id: number,
  status: Status,
): Promise<ActionResult<{ id: number; status: Status }>> {
  return runAction(async (req) => {
    const enrollmentId = validId(id)
    if (!enrollmentId) return fail(404, 'Not Found')
    if (!STATUSES.includes(status)) return fail(400, 'Unknown status.')
    const doc = await req.payload.update({
      collection: 'enrollments',
      id: enrollmentId,
      data: { status },
      depth: 0,
      overrideAccess: false,
      user: req.user,
      req,
    })
    return ok({ id: doc.id, status: doc.status })
  })
}
