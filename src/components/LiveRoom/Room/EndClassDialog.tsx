'use client'

import React from 'react'

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

/** "End class" confirmation. Focus starts on "Keep teaching", the safe choice. */
export function EndClassDialog({
  open,
  busy,
  onOpenChange,
  onConfirm,
}: {
  open: boolean
  busy: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}) {
  const keepRef = React.useRef<HTMLButtonElement>(null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        initialFocus={keepRef}
        className="gap-5 p-5 sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-semibold">
            End the class for everyone?
          </DialogTitle>
          <DialogDescription className="text-base">
            Students leave the room, recording stops and the class is marked as ended. You can open
            it again later from the class page.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="-mx-5 -mb-5 p-4">
          <DialogClose
            ref={keepRef}
            className="inline-flex h-10 items-center justify-center rounded-lg border border-border bg-background px-4 font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-brand"
          >
            Keep teaching
          </DialogClose>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="inline-flex h-10 items-center justify-center rounded-lg bg-destructive px-4 font-semibold text-white hover:bg-destructive/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-destructive disabled:opacity-60"
          >
            {busy ? 'Ending…' : 'End class'}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
