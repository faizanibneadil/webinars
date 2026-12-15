'use client'

import { useRouter } from 'next/navigation'
import React, { useState, useTransition } from 'react'

import { api } from '@/lib/api'

import { ConfirmButton } from '../teacher/ConfirmButton'

type Status = 'none' | 'pending' | 'approved' | 'rejected' | 'removed'
type Busy = Status | 'remove-keep' | 'remove-cancel'

/**
 * Admin actions on one person's teacher account (PATCH /api/users/:id teacherStatus).
 * The users hook keeps the role in step: approved -> teacher, anything else -> student.
 * Removing a teacher goes through POST /api/users/:id/remove-teacher, which can also end
 * or cancel the classes they host (`activeClasses` = their live + scheduled classes).
 */
export function TeacherApproval({
  id,
  status,
  role,
  activeClasses = 0,
}: {
  id: number
  status: Status
  role: 'admin' | 'teacher' | 'student'
  activeClasses?: number
}) {
  const router = useRouter()
  const [busy, setBusy] = useState<Busy | null>(null)
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, startRefresh] = useTransition()

  if (role === 'admin') return null

  async function run(key: Busy, fn: () => Promise<unknown>) {
    setBusy(key)
    setError(null)
    try {
      await fn()
      setAsking(false)
      startRefresh(() => router.refresh())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update.')
    } finally {
      setBusy(null)
    }
  }

  const set = (next: Status) =>
    run(next, () => api(`/users/${id}`, { method: 'PATCH', body: { teacherStatus: next } }))

  const remove = (classes: 'keep' | 'cancel') =>
    run(`remove-${classes}`, () =>
      api(`/users/${id}/remove-teacher`, { method: 'POST', body: { classes } }),
    )

  const off = busy !== null || refreshing
  const classWord =
    activeClasses === 1 ? '1 live or upcoming class' : `${activeClasses} live or upcoming classes`

  return (
    <div className="inline-actions" style={{ alignItems: 'center' }}>
      {status === 'pending' || status === 'rejected' || status === 'removed' ? (
        <button
          type="button"
          className="btn btn-dark btn-sm"
          disabled={off}
          onClick={() => set('approved')}
        >
          {busy === 'approved' ? 'Approving…' : 'Approve'}
        </button>
      ) : null}
      {status === 'none' ? (
        <ConfirmButton
          label="Make teacher"
          confirmLabel="Make teacher"
          question="They can create courses and run live classes. Continue?"
          className="btn btn-ghost btn-sm"
          disabled={off}
          onConfirm={() => set('approved')}
        />
      ) : null}
      {status === 'pending' ? (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={off}
          onClick={() => set('rejected')}
        >
          {busy === 'rejected' ? 'Saving…' : 'Reject'}
        </button>
      ) : null}
      {status === 'rejected' || status === 'removed' ? (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={off}
          onClick={() => set('none')}
        >
          {busy === 'none' ? 'Saving…' : 'Let them ask again'}
        </button>
      ) : null}
      {status === 'approved' && !asking ? (
        <button
          type="button"
          className="btn btn-danger btn-sm"
          disabled={off}
          onClick={() => setAsking(true)}
        >
          Remove teacher access
        </button>
      ) : null}
      {status === 'approved' && asking ? (
        <span
          className="inline-actions"
          role="group"
          aria-label="Remove teacher access"
          // Long question: keep the row's name column readable on desktop
          style={{ alignItems: 'center', maxWidth: '30rem' }}
        >
          {activeClasses > 0 ? (
            <>
              <span className="small" style={{ flexBasis: '100%' }}>
                They become a student again. They host {classWord}, which would have no one to run
                it.
              </span>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={off}
                onClick={() => remove('cancel')}
              >
                {busy === 'remove-cancel' ? 'Working…' : 'Remove and cancel classes'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={off}
                onClick={() => remove('keep')}
              >
                {busy === 'remove-keep' ? 'Working…' : 'Remove, keep classes'}
              </button>
            </>
          ) : (
            <>
              <span className="small">They become a student again. Continue?</span>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={off}
                onClick={() => remove('keep')}
              >
                {busy === 'remove-keep' ? 'Working…' : 'Remove'}
              </button>
            </>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={off}
            onClick={() => setAsking(false)}
          >
            Keep them
          </button>
        </span>
      ) : null}
      {error ? <span className="field-error">{error}</span> : null}
    </div>
  )
}
