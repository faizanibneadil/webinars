import config from '@payload-config'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

import type { User } from '@/payload-types'

import { homePathFor, requireUser } from './session'

/** Student pages: log in first; teachers and admins go to their own area. */
export const requireStudent = async (path: string): Promise<User> => {
  const user = await requireUser(path)
  if (user.role !== 'student') redirect(homePathFor(user))
  return user
}

export const getPayloadClient = () => getPayload({ config })
