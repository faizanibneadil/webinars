import type { User } from '@/payload-types'

/** Where a user lands after login. */
export const homePathFor = (user: Pick<User, 'role'>): string => {
  if (user.role === 'admin') return '/manage'
  if (user.role === 'teacher') return '/teacher'
  return '/student'
}
