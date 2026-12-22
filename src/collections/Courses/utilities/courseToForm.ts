import type { Course } from '@/payload-types'
import type { CourseFormValues } from '@/collections/Courses/components/CourseForm'
import { getPeople } from '@/utilities/getPeople'
import { getSavedPicks } from '@/utilities/getSavedPicks'
import { thumbOf } from '@/utilities/thumbOf'

export const courseToForm = async (c: Course): Promise<CourseFormValues> => {
  const { thumbnail, students, coHosts } = await getSavedPicks('courses', c.id)
  const people = await getPeople([...students, ...coHosts])
  const pick = (ids: number[]) =>
    ids.map((id) => people.get(id) ?? { id, name: null, username: `user-${id}` })
  return {
    id: c.id,
    title: c.title,
    description: c.description ?? '',
    thumbnail: thumbOf(c.thumbnail) ?? (thumbnail ? { id: thumbnail } : null),
    accessMode: c.accessMode,
    selectedStudents: pick(students),
    coHosts: pick(coHosts),
  }
}
