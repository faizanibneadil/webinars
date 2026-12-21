import { redirect } from 'next/navigation'

import type { User } from '@/payload-types'
import { getSessionUser } from './getSessionUser'

/** Use in server pages that need a login. Redirects to /login?next=<path> otherwise. */
export const requireUser = async (path: string): Promise<User> => {
  const user = await getSessionUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(path)}`)
  return user
}
