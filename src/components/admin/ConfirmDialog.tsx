'use client'

import React, { useEffect, useId, useRef } from 'react'

/**
 * Modal confirm step (native <dialog>, so focus is trapped and Esc closes it).
 * The parent owns `open`; Esc, the backdrop and the cancel button all call `onCancel`.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  actions,
  onCancel,
  cancelLabel = 'Cancel',
  busy = false,
  error,
}: {
  open: boolean
  title: string
  children?: React.ReactNode
  /** Confirm buttons, most important first */
  actions: React.ReactNode
  onCancel: () => void
  cancelLabel?: string
  busy?: boolean
  error?: string | null
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
      // Safe default: focus Cancel so a stray Enter can't run the destructive action
      cancelRef.current?.focus()
    }
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className="admin-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onCancel()
      }}
      onClick={(e) => {
        // A click on the backdrop lands on the <dialog> element itself
        if (e.target === e.currentTarget && !busy) onCancel()
      }}
    >
      <div className="admin-dialog-body">
        <h2 id={titleId}>{title}</h2>
        {children}
        {error ? (
          <p className="field-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="admin-dialog-actions">
          {actions}
          <button
            type="button"
            className="btn btn-quiet"
            disabled={busy}
            onClick={onCancel}
            ref={cancelRef}
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </dialog>
  )
}
