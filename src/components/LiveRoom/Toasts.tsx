'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'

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

export function Toasts({ toasts }: { toasts: Toast[] }) {
  return (
    <div className="room-toasts" aria-live="polite">
      {toasts.map((t) => (
        <p key={t.id} className={`room-toast${t.tone === 'error' ? ' is-error' : ''}`}>
          {t.text}
        </p>
      ))}
    </div>
  )
}
