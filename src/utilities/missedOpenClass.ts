import type { User, Webinar } from '@/payload-types'
import { getAccessScope } from './getAccessScope'
import { getRequest } from '@/lib/request'
import { isOpenWebinar } from './isOpenWebinar'

/**
 * True when the class is open to everyone and the student did not join it, so its
 * recordings are not for them. Uses the request's cached access scope: no extra query.
 */
export const missedOpenClass = async (
  user: User,
  w: Pick<Webinar, 'id' | 'accessMode' | 'course'>,
): Promise<boolean> => {
  const scope = await getAccessScope(await getRequest(user), user)
  return isOpenWebinar(scope, w) && !scope.attendedWebinarIds.includes(w.id)
}
