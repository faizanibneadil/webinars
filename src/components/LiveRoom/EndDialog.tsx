'use client'

import React, { useEffect, useRef } from 'react'

/** "End class" confirmation: focus moves in, Escape closes, Tab stays inside. */
export function EndDialog({
  busy,
  onCancel,
  onConfirm,
}: {
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const cardRef = useRef<HTMLDivElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    cancelRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCancel()
        return
      }
      if (e.key !== 'Tab' || !cardRef.current) return
      const items = [...cardRef.current.querySelectorAll<HTMLElement>('button:not(:disabled)')]
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      back?.focus?.()
    }
  }, [onCancel])
  return (
    <div
      className="room-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="end-title"
      aria-describedby="end-desc"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel()
      }}
    >
      <div className="room-dialog-card" ref={cardRef}>
        <h2 id="end-title">End the class for everyone?</h2>
        <p id="end-desc">
          Students leave the room, recording stops and the class is marked as ended. You can open it
          again later from the class page.
        </p>
        <div className="room-dialog-actions">
          <button ref={cancelRef} type="button" className="btn btn-ghost-dark" onClick={onCancel}>
            Keep teaching
          </button>
          <button type="button" className="room-end" disabled={busy} onClick={onConfirm}>
            {busy ? 'Ending…' : 'End class'}
          </button>
        </div>
      </div>
    </div>
  )
}
