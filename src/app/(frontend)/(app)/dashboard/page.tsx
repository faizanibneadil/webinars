import { redirect } from 'next/navigation'
import { getSessionUser } from '@/utilities/getSessionUser'
import { homePathFor } from '@/utilities/homePathFor'

export const dynamic = 'force-dynamic'

/** After login: send each role to its own home. */
export default async function DashboardRedirect() {
  const user = await getSessionUser()
  redirect(user ? homePathFor(user) : '/login')
}
