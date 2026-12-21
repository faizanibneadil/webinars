import type { User } from '@/payload-types'
import { getRequest } from '@/lib/request'

// Data for the student area (/student). Everything is read with the student's own access
// rules (overrideAccess: false), so a page never shows more than the API would. The only
// exception is coursePreview(): titles and times of a course's classes, so a student can see
// what a course they may ask to join contains.
//
// What a student can READ is a little wider than what they can JOIN:
//   - classes/courses with access mode "enrollment" are visible to everyone (to ask to join),
//     but only joinable with an approved enrollment.
//   - every other visible class/course is joinable (the access rules only show it then).

/**
 * Read as this user, through the page's shared request (one access scope per page view).
 * The `payload` argument of the helpers is kept for callers; the request carries the same one.
 */
export const asUser = async (user: User) => ({
  req: await getRequest(user),
  overrideAccess: false as const,
})
