'use server'

import { type ActionResult, fail, ok } from '@/lib/actionResult'
import type { Webinar } from '@/payload-types'
import { moveToTrash } from '@/utilities/moveToTrash'

import { runAction, validId } from './context'

/** What the class form saves (the same body it sent to the REST API) */
export type WebinarInput = {
  title: string
  description: string | null
  topic: string | null
  thumbnail: number | null
  startTime: string
  duration: number
  course: number | null
  accessMode: Webinar['accessMode']
  selectedStudents: number[]
  coHosts: number[]
  features: Webinar['features']
  status?: Webinar['status']
}

const STATUSES: Webinar['status'][] = ['draft', 'scheduled', 'live', 'ended', 'cancelled']

const pick = (input: WebinarInput): Partial<Webinar> => {
  const data: Partial<Webinar> = {
    title: input?.title,
    description: input?.description ?? null,
    topic: input?.topic ?? null,
    thumbnail: input?.thumbnail ?? null,
    startTime: input?.startTime,
    duration: input?.duration,
    course: input?.course ?? null,
    accessMode: input?.accessMode,
    selectedStudents: input?.selectedStudents ?? [],
    coHosts: input?.coHosts ?? [],
    features: input?.features,
  }
  if (input?.status !== undefined) data.status = input.status
  return data
}

const common = (req: Parameters<Parameters<typeof runAction>[0]>[0]) =>
  ({ depth: 0, overrideAccess: false, user: req.user, req }) as const

/** Create a class (id null) or save changes to one. The Webinars rules decide who may. */
export async function saveWebinar(
  id: number | null,
  input: WebinarInput,
): Promise<ActionResult<{ id: number }>> {
  return runAction(async (req) => {
    if (id === null || id === undefined) {
      const doc = await req.payload.create({
        collection: 'webinars',
        data: pick(input) as Webinar,
        ...common(req),
      })
      return ok({ id: doc.id })
    }
    const webinarId = validId(id)
    if (!webinarId) return fail(404, 'Not Found')
    const doc = await req.payload.update({
      collection: 'webinars',
      id: webinarId,
      data: pick(input),
      ...common(req),
    })
    return ok({ id: doc.id })
  })
}

/** Schedule, cancel or restore a class (the same update as PATCH /api/webinars/:id). */
export async function setWebinarStatus(
  id: number,
  status: Webinar['status'],
): Promise<ActionResult<{ id: number; status: Webinar['status'] }>> {
  return runAction(async (req) => {
    const webinarId = validId(id)
    if (!webinarId) return fail(404, 'Not Found')
    if (!STATUSES.includes(status)) return fail(400, 'Unknown class status.')
    const doc = await req.payload.update({
      collection: 'webinars',
      id: webinarId,
      data: { status },
      ...common(req),
    })
    return ok({ id: doc.id, status: doc.status })
  })
}

/** Moves a class to the trash. */
export async function deleteWebinar(id: number): Promise<ActionResult<null>> {
  return runAction(async (req) => {
    const webinarId = validId(id)
    if (!webinarId) return fail(404, 'Not Found')
    await moveToTrash(req, 'webinars', webinarId)
    return ok(null)
  })
}
