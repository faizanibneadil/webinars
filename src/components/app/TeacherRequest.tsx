'use client'

import { useRouter } from 'next/navigation'
import React, { useState } from 'react'

import { api } from '@/lib/api'
import type { User } from '@/payload-types'

type Props = { userId: number; status: User['teacherStatus'] }

/** Lets a student ask to become a teacher (an admin approves it under /manage/teachers). */
export function TeacherRequest({ userId, status }: Props) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function request() {
    setPending(true)
    setError(null)
    try {
      await api(`/users/${userId}`, { method: 'PATCH', body: { teacherStatus: 'pending' } })
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send your request.')
    } finally {
      setPending(false)
    }
  }

  if (status === 'pending') {
    return (
      <section className="panel stack" aria-live="polite">
        <h2 style={{ fontSize: '1.25rem' }}>Teacher request sent</h2>
        <div className="alert alert-warning">
          Your request to become a teacher is waiting for admin approval. You can keep using the
          site as a student until then. Refresh this page after you are approved.
        </div>
      </section>
    )
  }

  if (status === 'removed') {
    return (
      <section className="panel stack">
        <h2 style={{ fontSize: '1.25rem' }}>Teacher access</h2>
        <div className="alert alert-info">
          Your teacher access was removed by the admin, so you are a student again. Please contact
          the admin if you want to teach again.
        </div>
      </section>
    )
  }

  if (status === 'rejected') {
    return (
      <section className="panel stack">
        <h2 style={{ fontSize: '1.25rem' }}>Teacher request</h2>
        <div className="alert alert-info">
          Your teacher request was not approved. Please contact the admin if you think this is a
          mistake.
        </div>
      </section>
    )
  }

  return (
    <section className="panel stack" id="teacher-access">
      <h2 style={{ fontSize: '1.25rem' }}>Want to teach?</h2>
      <p className="muted">
        Ask to become a teacher. After the admin approves, you can create courses and run live
        classes.
      </p>
      {error ? (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      ) : null}
      <div>
        <button type="button" className="btn btn-dark" onClick={request} disabled={pending}>
          {pending ? 'Sending…' : 'Request teacher access'}
        </button>
      </div>
    </section>
  )
}
