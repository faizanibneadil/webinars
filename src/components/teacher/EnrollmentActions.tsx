'use client'

import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'

import { IconCheck } from '@/components/ui/icons'
import { useServerActions } from '@/components/actions/ServerActionsProvider'
import { unwrap } from '@/lib/actionResult'

/** Approve / reject (or undo) one enrollment request. */
export function EnrollmentActions({
  id,
  status,
}: {
  id: number
  status: 'pending' | 'approved' | 'rejected'
}) {
  const router = useRouter()
  const { enrollments } = useServerActions()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Stay disabled until the list shows the new status
  const [refreshing, startRefresh] = useTransition()

  async function set(next: 'approved' | 'rejected' | 'pending') {
    setBusy(next)
    setError(null)
    try {
      await unwrap(enrollments.setStatus(id, next))
      startRefresh(() => router.refresh())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="inline-actions request-actions">
      {status !== 'approved' ? (
        <button
          type="button"
          className="btn btn-secondary btn-sm btn-approve"
          disabled={busy !== null || refreshing}
          onClick={() => set('approved')}
        >
          <IconCheck />
          {busy === 'approved' ? 'Approving…' : 'Approve'}
        </button>
      ) : null}
      {status !== 'rejected' ? (
        <button
          type="button"
          className="btn btn-quiet btn-sm"
          disabled={busy !== null || refreshing}
          onClick={() => set('rejected')}
        >
          {busy === 'rejected' ? 'Saving…' : status === 'approved' ? 'Remove access' : 'Reject'}
        </button>
      ) : null}
      {error ? (
        <span className="field-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  )
}
