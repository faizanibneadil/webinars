'use client'

import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'

import { useServerActions } from '@/components/actions/ServerActionsProvider'
import { unwrap } from '@/lib/actionResult'

/** Let a student who was removed from the live room join again. */
export function LetBackIn({ webinarId, userId }: { webinarId: number; userId: number }) {
  const router = useRouter()
  const { live } = useServerActions()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, startRefresh] = useTransition()

  async function allow() {
    setBusy(true)
    setError(null)
    try {
      await unwrap(live.setStudentRemoval(webinarId, userId, { allow: true }))
      startRefresh(() => router.refresh())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="inline-actions">
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={busy || refreshing}
        onClick={allow}
      >
        {busy ? 'Letting in…' : 'Let back in'}
      </button>
      {error ? (
        <span className="field-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  )
}
