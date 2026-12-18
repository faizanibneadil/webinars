'use client'

import { useRouter } from 'next/navigation'
import React, { useState } from 'react'

import { useServerActions } from '@/components/actions/ServerActionsProvider'
import { unwrap } from '@/lib/actionResult'
import { site } from '@/lib/site'
import type { User } from '@/payload-types'

type Props = {
  /** The logged-in user (the request is always for yourself) */
  userId?: number
  status: User['teacherStatus']
}

/** Lets a student ask to become a teacher (an admin approves it under /manage/teachers). */
export function TeacherRequest({ status }: Props) {
  const router = useRouter()
  const { users } = useServerActions()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function request() {
    setPending(true)
    setError(null)
    try {
      await unwrap(users.requestTeacherAccess())
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send your request.')
    } finally {
      setPending(false)
    }
  }

  let title = `Teach on ${site.name}`
  let body: React.ReactNode
  if (status === 'pending') {
    title = 'Teacher request sent'
    body = (
      <p>
        An admin will look at your request. You can keep using the site as a student until then.
      </p>
    )
  } else if (status === 'removed') {
    title = 'Teacher access'
    body = (
      <p>
        The admin removed your teacher access, so you are a student again. Contact the admin if you
        want to teach again.
      </p>
    )
  } else if (status === 'rejected') {
    title = 'Teacher request'
    body = (
      <p>
        Your teacher request was not approved. Contact the admin if you think this is a mistake.
      </p>
    )
  } else {
    body = (
      <>
        <p>Run your own live classes and courses. An admin approves teacher access.</p>
        <div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={request}
            disabled={pending}
          >
            {pending ? 'Sending…' : 'Request teacher access'}
          </button>
        </div>
      </>
    )
  }

  return (
    <section className="teach-callout" id="teacher-access" aria-live="polite">
      <h2>{title}</h2>
      {body}
      {error ? (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      ) : null}
    </section>
  )
}
