import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import React from 'react'

import { AuthShell } from '@/components/auth/AuthShell'
import { SignupForm } from '@/components/auth/SignupForm'
import { getSessionUser, homePathFor, safeNext } from '@/lib/session'

export const metadata: Metadata = { title: 'Sign up' }
export const dynamic = 'force-dynamic'

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const next = safeNext(params.next)
  const user = await getSessionUser()
  if (user) redirect(next ?? homePathFor(user))

  return (
    <AuthShell
      title="Create your account"
      intro="It is free. No email or payment needed."
      sideTitle="Learn and teach live, from anywhere"
      sidePoints={[
        'Live classes with whiteboard, chat and raised hands.',
        'Recordings to watch again after class.',
        'Teachers can run full courses or single classes.',
      ]}
    >
      <SignupForm initialAs={params.as === 'teacher' ? 'teacher' : 'student'} next={next} />
    </AuthShell>
  )
}
