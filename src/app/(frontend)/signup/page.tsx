import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import React from 'react'

import { AuthShell } from '@/components/AuthShell'
import { SignupForm } from '@/components/SignupForm'
import { getSessionUser } from '@/utilities/getSessionUser'
import { homePathFor } from '@/utilities/homePathFor'
import { safeNext } from '@/utilities/safeNext'

export const metadata: Metadata = { title: 'Sign up' }
export const dynamic = 'force-dynamic'

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const next = safeNext(params.next)
  // Old "sign up as teacher" links now go to the separate teacher application page
  if (params.as === 'teacher') redirect('/become-a-teacher')
  const user = await getSessionUser()
  if (user) redirect(next ?? homePathFor(user))

  return (
    <AuthShell
      title="Create your account"
      intro="It is free. No email or payment needed."
      sideTitle="Learn live, from anywhere"
      sidePoints={[
        'Live classes with whiteboard, chat and raised hands.',
        'Recordings to watch again after class.',
        'Join single classes or full courses.',
      ]}
    >
      <SignupForm next={next} />
    </AuthShell>
  )
}
