'use server'

import { type ActionResult, fail, ok } from '@/lib/actionResult'
import type { Course } from '@/payload-types'

import { runAction, validId } from './context'

/** What the course form saves (the same body it sent to the REST API) */
export type CourseInput = {
  title: string
  description: string | null
  thumbnail: number | null
  accessMode: Course['accessMode']
  selectedStudents: number[]
  coHosts: number[]
}

const pick = (input: CourseInput): Partial<Course> => ({
  title: input?.title,
  description: input?.description ?? null,
  thumbnail: input?.thumbnail ?? null,
  accessMode: input?.accessMode,
  selectedStudents: input?.selectedStudents ?? [],
  coHosts: input?.coHosts ?? [],
})

/** Create a course (id null) or save changes to one. The Courses rules decide who may. */
export async function saveCourse(
  id: number | null,
  input: CourseInput,
): Promise<ActionResult<{ id: number }>> {
  return runAction(async (req) => {
    const common = { depth: 0, overrideAccess: false, user: req.user, req } as const
    if (id === null || id === undefined) {
      const doc = await req.payload.create({
        collection: 'courses',
        data: pick(input) as Course,
        ...common,
      })
      return ok({ id: doc.id })
    }
    const courseId = validId(id)
    if (!courseId) return fail(404, 'Not Found')
    const doc = await req.payload.update({
      collection: 'courses',
      id: courseId,
      data: pick(input),
      ...common,
    })
    return ok({ id: doc.id })
  })
}

export async function deleteCourse(id: number): Promise<ActionResult<null>> {
  return runAction(async (req) => {
    const courseId = validId(id)
    if (!courseId) return fail(404, 'Not Found')
    await req.payload.delete({
      collection: 'courses',
      id: courseId,
      depth: 0,
      overrideAccess: false,
      user: req.user,
      req,
    })
    return ok(null)
  })
}
