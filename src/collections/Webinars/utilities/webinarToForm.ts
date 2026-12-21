import type { Webinar } from '@/payload-types'
import type { WebinarFormValues } from '@/collections/Webinars/components/WebinarForm'
import { idsOf } from '@/utilities/idsOf'
import { getPeople } from '@/utilities/getPeople'
import { thumbOf } from '@/utilities/thumbOf'
import { parseRelId } from '@/utilities/parseRelId'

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
    course: parseRelId(w.course),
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
