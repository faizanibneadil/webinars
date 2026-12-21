import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import React from 'react'

import { AuthShell } from '@/components/AuthShell'
import { LoginForm } from '@/components/LoginForm'
import { getSessionUser } from '@/utilities/getSessionUser'
import { homePathFor } from '@/utilities/homePathFor'
import { safeNext } from '@/utilities/safeNext'

export const metadata: Metadata = { title: 'Log in' }
export const dynamic = 'force-dynamic'

export default async function LoginPage({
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
      title="Welcome back"
      intro="Log in with your username and password."
      sideTitle="Your classes are waiting"
      sidePoints={[
        'Join live classes from your dashboard.',
        'Watch recordings your teacher has shared.',
        'Teachers manage courses, classes and students.',
      ]}
    >
      {params.created ? (
        <div className="alert alert-success">Your account is ready. Please log in.</div>
      ) : null}
      <LoginForm next={next} />
    </AuthShell>
  )
}
