'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'

import { cn } from '@/lib/utils'

export type Toast = { id: number; text: string; tone: 'info' | 'error' }
export type ToastFn = (text: string, tone?: Toast['tone']) => void

/** Short messages at the bottom of the room. Keeps the last three; each goes after 6 s. */
export function useToasts(): { toasts: Toast[]; toast: ToastFn } {
  const [toasts, setToasts] = useState<Toast[]>([])
  const toastId = useRef(0)
  const timers = useRef(new Set<number>())
  useEffect(() => {
    const set = timers.current
    return () => set.forEach((t) => window.clearTimeout(t))
  }, [])
  const toast = useCallback<ToastFn>((text, tone = 'info') => {
    const id = ++toastId.current
    setToasts((list) => [...list.slice(-2), { id, text, tone }])
    const timer = window.setTimeout(() => {
      timers.current.delete(timer)
      setToasts((list) => list.filter((t) => t.id !== id))
    }, 6000)
    timers.current.add(timer)
  }, [])
  return { toasts, toast }
}

/**
 * Stacked at the bottom of the stage, clear of the controls, panels and chat input. The phone
 * stage is small, so there only the newest toast shows.
 */
export function Toasts({ toasts }: { toasts: Toast[] }) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex flex-col items-center gap-2"
    >
      {toasts.map((t) => (
        <p
          key={t.id}
          className={cn(
            'max-w-md rounded-xl px-3 py-2 text-sm font-medium shadow-lg not-last:max-lg:hidden lg:px-4 lg:py-2.5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2',
            t.tone === 'error' ? 'bg-destructive text-white' : 'bg-chalk text-board',
          )}
        >
          {t.text}
        </p>
      ))}
    </div>
  )
}
