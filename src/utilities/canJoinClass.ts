import type { Webinar } from '@/payload-types'
import type { MyEnrollments } from './getMyEnrollments'

/** May the student open the live room of this (visible) class? */
export const canJoinClass = (w: Pick<Webinar, 'id' | 'accessMode'>, mine: MyEnrollments) =>
  w.accessMode !== 'enrollment' || mine.webinars.get(w.id)?.status === 'approved'
