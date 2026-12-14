'use client'

import React, { useState } from 'react'

import { api } from '@/lib/api'

export function LogoutButton({ className = 'btn btn-ghost btn-sm' }: { className?: string }) {
  const [pending, setPending] = useState(false)

  async function logout() {
    setPending(true)
    try {
      await api('/users/logout', { method: 'POST' })
    } catch {
      // Cookie may already be gone; continue to the home page either way
    }
    window.location.assign('/')
  }

  return (
    <button type="button" className={className} onClick={logout} disabled={pending}>
      {pending ? 'Logging out…' : 'Log out'}
    </button>
  )
}
