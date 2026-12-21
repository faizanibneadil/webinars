import type { Course } from '@/payload-types'
import type { CourseFormValues } from '@/collections/Courses/components/CourseForm'
import { idsOf } from '@/utilities/idsOf'
import { getPeople } from '@/utilities/getPeople'
import { thumbOf } from '@/utilities/thumbOf'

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
