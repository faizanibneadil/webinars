'use client'

import React, { useState } from 'react'

/** A button that asks "Are you sure?" inline before running a risky action. */
export function ConfirmButton({
  label,
  confirmLabel,
  question,
  onConfirm,
  className = 'btn btn-danger btn-sm',
  disabled,
}: {
  label: string
  confirmLabel: string
  question: string
  onConfirm: () => Promise<void> | void
  className?: string
  disabled?: boolean
}) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!asking) {
    return (
      <button
        type="button"
        className={className}
        disabled={disabled}
        onClick={() => setAsking(true)}
      >
        {label}
      </button>
    )
  }
  return (
    <span
      className="inline-actions"
      role="group"
      aria-label={question}
      style={{ alignItems: 'center' }}
    >
      <span className="small">{question}</span>
      <button
        type="button"
        className="btn btn-danger btn-sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await onConfirm()
          } finally {
            setBusy(false)
            setAsking(false)
          }
        }}
      >
        {busy ? 'Working…' : confirmLabel}
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        disabled={busy}
        onClick={() => setAsking(false)}
      >
        Keep it
      </button>
    </span>
  )
}
