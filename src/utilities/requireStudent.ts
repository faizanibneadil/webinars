import { redirect } from 'next/navigation'

import type { User } from '@/payload-types'
import { homePathFor } from './homePathFor'
import { requireUser } from './requireUser'

/** Student pages: log in first; teachers and admins go to their own area. */
export const requireStudent = async (path: string): Promise<User> => {
  const user = await requireUser(path)
  if (user.role !== 'student') redirect(homePathFor(user))
  return user
}
