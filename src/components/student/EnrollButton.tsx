'use client'

import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'

import { useServerActions } from '@/components/actions/ServerActionsProvider'
import { unwrap } from '@/lib/actionResult'

type State = { id: number; status: 'pending' | 'approved' | 'rejected' } | 'none'

/**
 * Ask to join a course or class that needs the teacher's approval, or take back a request
 * that is still waiting. Approved and declined requests are final here.
 */
export function EnrollButton({
  kind,
  targetId,
  state,
}: {
  kind: 'course' | 'webinar'
  targetId: number
  state: State
}) {
  const router = useRouter()
  const { enrollments } = useServerActions()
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
    run(() =>
      unwrap(enrollments.request(kind === 'course' ? { course: targetId } : { webinar: targetId })),
    )
  const withdraw = (id: number) => run(() => unwrap(enrollments.withdraw(id)))
  const working = busy || refreshing

  let body: React.ReactNode
  if (state === 'none') {
    body = (
      <>
        <p>The teacher approves who joins this {what}.</p>
        <button
          type="button"
          className="btn btn-primary btn-block"
          onClick={request}
          disabled={working}
        >
          {working ? 'Sending…' : `Ask to join this ${what}`}
        </button>
      </>
    )
  } else if (state.status === 'pending') {
    body = (
      <>
        <p>Your request is waiting for the teacher to approve it.</p>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => withdraw(state.id)}
          disabled={working}
        >
          {working ? 'Working…' : 'Cancel request'}
        </button>
      </>
    )
  } else if (state.status === 'rejected') {
    body = (
      <p>
        The teacher did not approve your request for this {what}. Ask your teacher if you think this
        is a mistake.
      </p>
    )
  } else {
    body = <p>You are enrolled in this {what}.</p>
  }

  return (
    <div className="enroll-state">
      {body}
      {error ? (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      ) : null}
    </div>
  )
}
