import type { CourseFormValues } from '@/components/teacher/CourseForm'
import type { WebinarFormValues } from '@/components/teacher/WebinarForm'
import type { Course, Media, Webinar } from '@/payload-types'

import { getPeople, relId } from './teacher'

const thumbOf = (m: unknown) =>
  m && typeof m === 'object' ? { id: (m as Media).id, url: (m as Media).url ?? null } : null

const idsOf = (list: unknown): number[] =>
  Array.isArray(list) ? (list.map(relId).filter((v) => v !== null) as number[]) : []

/** Turn a saved webinar into the form's starting values (names for picked people included). */
export const webinarToForm = async (w: Webinar): Promise<WebinarFormValues> => {
  const students = idsOf(w.selectedStudents)
  const coHosts = idsOf(w.coHosts)
  const people = await getPeople([...students, ...coHosts])
  const pick = (ids: number[]) =>
    ids.map((id) => people.get(id) ?? { id, name: null, username: `user-${id}` })
  return {
    id: w.id,
    title: w.title,
    description: w.description ?? '',
    topic: w.topic ?? '',
    thumbnail: thumbOf(w.thumbnail),
    startTime: w.startTime,
    duration: w.duration,
    course: relId(w.course),
    accessMode: w.accessMode,
    selectedStudents: pick(students),
    coHosts: pick(coHosts),
    features: {
      whiteboard: w.features?.whiteboard ?? true,
      autoRecording: w.features?.autoRecording ?? false,
      chat: w.features?.chat ?? true,
      attendance: w.features?.attendance ?? false,
    },
    status: w.status,
  }
}

export const courseToForm = async (c: Course): Promise<CourseFormValues> => {
  const students = idsOf(c.selectedStudents)
  const coHosts = idsOf(c.coHosts)
  const people = await getPeople([...students, ...coHosts])
  const pick = (ids: number[]) =>
    ids.map((id) => people.get(id) ?? { id, name: null, username: `user-${id}` })
  return {
    id: c.id,
    title: c.title,
    description: c.description ?? '',
    thumbnail: thumbOf(c.thumbnail),
    accessMode: c.accessMode,
    selectedStudents: pick(students),
    coHosts: pick(coHosts),
  }
}

/** A sensible first start time: next full hour, at least 30 minutes from now. */
export const defaultStart = () => {
  const d = new Date(Date.now() + 30 * 60_000)
  d.setMinutes(0, 0, 0)
  d.setHours(d.getHours() + 1)
  return d.toISOString()
}
