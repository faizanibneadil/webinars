import { redirect } from 'next/navigation'

import { getSessionUser, homePathFor } from '@/lib/session'

export const dynamic = 'force-dynamic'

/** After login: send each role to its own home. */
export default async function DashboardRedirect() {
  const user = await getSessionUser()
  redirect(user ? homePathFor(user) : '/login')
}
