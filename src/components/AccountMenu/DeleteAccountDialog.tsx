'use client'

import React, { useRef, useState } from 'react'

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useServerActions } from '@/providers/ServerActions'
import { unwrap } from '@/utilities/unwrap'

/** "Delete my account" confirmation. Focus starts on "Keep my account", the safe choice. */
export function DeleteAccountDialog({
  open,
  onOpenChange,
  onDeleted,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDeleted: () => void
}) {
  const { users } = useServerActions()
  const keepRef = useRef<HTMLButtonElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function remove() {
    setBusy(true)
    setError(null)
    try {
      await unwrap(users.deleteMyAccount())
      onDeleted()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete your account.')
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        initialFocus={keepRef}
        className="gap-5 p-5 sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-semibold">
            Delete your account?
          </DialogTitle>
          <DialogDescription className="text-base">
            You will be logged out and cannot log in again. Your username stays taken, and only an
            admin can bring the account back.
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <p role="alert" className="font-medium text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter className="-mx-5 -mb-5 p-4">
          <DialogClose
            ref={keepRef}
            className="inline-flex h-11 items-center justify-center rounded-lg border border-border bg-background px-4 font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-brand"
          >
            Keep my account
          </DialogClose>
          <button
            type="button"
            disabled={busy}
            onClick={remove}
            className="inline-flex h-11 items-center justify-center rounded-lg bg-destructive px-4 font-semibold text-white hover:bg-destructive/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destructive disabled:opacity-60"
          >
            {busy ? 'Deleting…' : 'Delete my account'}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
