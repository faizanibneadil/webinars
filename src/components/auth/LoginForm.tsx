'use client'

import Link from 'next/link'
import React, { useState } from 'react'

import { useServerActions } from '@/components/actions/ServerActionsProvider'
import { ApiError, unwrap } from '@/lib/actionResult'
import { LOGIN_FAILED_MESSAGE } from '@/lib/authRules'

export function LoginForm({ next }: { next: string | null }) {
  const { auth } = useServerActions()
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setPending(true)
    setError(null)
    try {
      await unwrap(
        auth.login({
          username: String(form.get('username') ?? '')
            .trim()
            .toLowerCase(),
          password: String(form.get('password') ?? ''),
        }),
      )
      // Full navigation so every server component sees the new cookie
      window.location.assign(next ?? '/dashboard')
    } catch (err) {
      // 401: wrong username/password. 429: too many attempts (the server's text says what to do).
      setError(
        err instanceof ApiError && err.status === 401
          ? LOGIN_FAILED_MESSAGE
          : err instanceof Error
            ? err.message
            : 'Could not log in.',
      )
      setPending(false)
    }
  }

  return (
    <form className="form" onSubmit={onSubmit} noValidate={false}>
      {error ? (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      ) : null}
      <div className="field">
        <label htmlFor="username">Username</label>
        <input
          className="input"
          id="username"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
        />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input
          className="input"
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>
      <button
        className="btn btn-primary btn-lg btn-pill btn-block"
        type="submit"
        disabled={pending}
      >
        {pending ? 'Logging in…' : 'Log in'}
      </button>
      <p className="small muted">
        New here?{' '}
        <Link className="link" href={next ? `/signup?next=${encodeURIComponent(next)}` : '/signup'}>
          Create an account
        </Link>
      </p>
    </form>
  )
}
