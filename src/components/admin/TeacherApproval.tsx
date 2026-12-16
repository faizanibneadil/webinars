'use client'

import { useRouter } from 'next/navigation'
import React, { useRef, useState, useTransition } from 'react'

import { IconCheck, IconExternal, IconUserPlus, IconX } from '@/components/ui/icons'
import { Menu, MenuItem, MenuSeparator } from '@/components/ui/Menu'
import { api } from '@/lib/api'

import { ConfirmDialog } from './ConfirmDialog'

type Status = 'none' | 'pending' | 'approved' | 'rejected' | 'removed'
type Busy = Status | 'remove-keep' | 'remove-cancel'
type Asking = 'make-teacher' | 'remove' | null

/**
 * Admin actions on one person's teacher account (PATCH /api/users/:id teacherStatus).
 * The users hook keeps the role in step: approved -> teacher, anything else -> student.
 * Removing a teacher goes through POST /api/users/:id/remove-teacher, which can also end
 * or cancel the classes they host (`activeClasses` = their live + scheduled classes).
 *
 * Layout: one visible main action ("Approve" or "Make teacher") as a small button, Reject
 * as a quiet button when `showReject` (request lists), and everything else in an overflow
 * menu (Edit in Payload, Reject, Let them ask again, Remove teacher access).
 */
export function TeacherApproval({
  id,
  name,
  status,
  role,
  activeClasses = 0,
  showReject = false,
  menu = true,
}: {
  id: number
  /** Shown in confirm dialogs and the menu's accessible name */
  name: string
  status: Status
  role: 'admin' | 'teacher' | 'student'
  activeClasses?: number
  /** Show Reject next to Approve (request lists) instead of inside the menu */
  showReject?: boolean
  /** Show the overflow menu (off on the compact overview list) */
  menu?: boolean
}) {
  const router = useRouter()
  const rootRef = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState<Busy | null>(null)
  const [asking, setAsking] = useState<Asking>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, startRefresh] = useTransition()

  const editHref = `/admin/collections/users/${id}`

  async function run(key: Busy, fn: () => Promise<unknown>) {
    setBusy(key)
    setError(null)
    try {
      await fn()
      setAsking(null)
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

  const closeDialog = () => {
    setAsking(null)
    setError(null)
    // The menu item that opened the dialog is gone: put focus back on a control in this row
    requestAnimationFrame(() =>
      rootRef.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus(),
    )
  }

  const off = busy !== null || refreshing
  const isAdmin = role === 'admin'
  const canApprove =
    !isAdmin && (status === 'pending' || status === 'rejected' || status === 'removed')
  const classWord =
    activeClasses === 1 ? '1 live or upcoming class' : `${activeClasses} live or upcoming classes`

  return (
    <div className="row-actions" ref={rootRef}>
      {canApprove ? (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={off}
          onClick={() => set('approved')}
        >
          <IconCheck className="icon-success" />
          {busy === 'approved' ? 'Approving…' : 'Approve'}
        </button>
      ) : null}
      {!isAdmin && status === 'none' ? (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={off}
          onClick={() => setAsking('make-teacher')}
        >
          Make teacher
        </button>
      ) : null}
      {!isAdmin && status === 'pending' && showReject ? (
        <button
          type="button"
          className="btn btn-quiet btn-sm"
          disabled={off}
          onClick={() => set('rejected')}
        >
          {busy === 'rejected' ? 'Saving…' : 'Reject'}
        </button>
      ) : null}

      {menu ? (
        <Menu label={`More actions for ${name}`}>
          {/* Payload admin has its own root layout: full page load */}
          <MenuItem href={editHref} external icon={<IconExternal />}>
            Edit in Payload
          </MenuItem>
          {!isAdmin && status === 'pending' && !showReject ? (
            <MenuItem icon={<IconX />} disabled={off} onSelect={() => set('rejected')}>
              Reject request
            </MenuItem>
          ) : null}
          {!isAdmin && (status === 'rejected' || status === 'removed') ? (
            <MenuItem icon={<IconUserPlus />} disabled={off} onSelect={() => set('none')}>
              Let them ask again
            </MenuItem>
          ) : null}
          {!isAdmin && status === 'approved' ? (
            <>
              <MenuSeparator />
              <MenuItem danger icon={<IconX />} disabled={off} onSelect={() => setAsking('remove')}>
                Remove teacher access
              </MenuItem>
            </>
          ) : null}
        </Menu>
      ) : null}

      {error && !asking ? (
        <span className="field-error" role="alert">
          {error}
        </span>
      ) : null}

      <ConfirmDialog
        open={asking === 'make-teacher'}
        title={`Make ${name} a teacher?`}
        onCancel={closeDialog}
        busy={off}
        error={error}
        actions={
          <button
            type="button"
            className="btn btn-primary"
            disabled={off}
            onClick={() => set('approved')}
          >
            {busy === 'approved' ? 'Saving…' : 'Make teacher'}
          </button>
        }
      >
        <p>They can create courses and run live classes.</p>
      </ConfirmDialog>

      <ConfirmDialog
        open={asking === 'remove'}
        title={`Remove teacher access for ${name}?`}
        onCancel={closeDialog}
        cancelLabel="Keep them"
        busy={off}
        error={error}
        actions={
          activeClasses > 0 ? (
            <>
              <button
                type="button"
                className="btn btn-danger"
                disabled={off}
                onClick={() => remove('cancel')}
              >
                {busy === 'remove-cancel' ? 'Working…' : 'Remove and cancel classes'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={off}
                onClick={() => remove('keep')}
              >
                {busy === 'remove-keep' ? 'Working…' : 'Remove, keep classes'}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-danger"
              disabled={off}
              onClick={() => remove('keep')}
            >
              {busy === 'remove-keep' ? 'Working…' : 'Remove access'}
            </button>
          )
        }
      >
        <p>
          They become a student again.
          {activeClasses > 0 ? ` They host ${classWord}, which would have no one to run them.` : ''}
        </p>
      </ConfirmDialog>
    </div>
  )
}
