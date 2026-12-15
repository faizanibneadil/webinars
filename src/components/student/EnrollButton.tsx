'use client'

import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'

import { api } from '@/lib/api'

type State = { id: number; status: 'pending' | 'approved' | 'rejected' } | 'none'

/**
 * Ask to join a course or class that needs the teacher's approval, or take back a request
 * that is still waiting. Approved and declined requests are final here.
 */
export function EnrollButton({
  kind,
  targetId,
  state,
  dark = false,
}: {
  kind: 'course' | 'webinar'
  targetId: number
  state: State
  dark?: boolean
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, startRefresh] = useTransition()
  const what = kind === 'course' ? 'course' : 'class'

  async function run(fn: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await fn()
      startRefresh(() => router.refresh())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const request = () =>
    run(() => api('/enrollments', { method: 'POST', body: { [kind]: targetId } }))
  const withdraw = (id: number) => run(() => api(`/enrollments/${id}`, { method: 'DELETE' }))
  const working = busy || refreshing

  let body: React.ReactNode
  if (state === 'none') {
    body = (
      <button
        type="button"
        className={dark ? 'btn btn-primary' : 'btn btn-dark'}
        onClick={request}
        disabled={working}
      >
        {working ? 'Sending…' : `Ask to join this ${what}`}
      </button>
    )
  } else if (state.status === 'pending') {
    body = (
      <div className="enroll-state">
        <p>Your request is waiting for the teacher to approve it.</p>
        <button
          type="button"
          className={dark ? 'btn btn-ghost btn-sm' : 'btn btn-danger btn-sm'}
          onClick={() => withdraw(state.id)}
          disabled={working}
        >
          {working ? 'Working…' : 'Cancel request'}
        </button>
      </div>
    )
  } else if (state.status === 'rejected') {
    body = (
      <p className="enroll-state">
        The teacher did not approve your request for this {what}. Ask your teacher if you think this
        is a mistake.
      </p>
    )
  } else {
    body = <p className="enroll-state">You are enrolled in this {what}.</p>
  }

  return (
    <div className="stack" style={{ gap: '0.75rem' }}>
      {body}
      {error ? (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      ) : null}
    </div>
  )
}
