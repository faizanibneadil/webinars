'use client'

import Link from 'next/link'
import React, { useEffect, useRef, useState } from 'react'

import { useServerActions } from '@/components/actions/ServerActionsProvider'
import { ApiError, type FieldErrors, unwrap } from '@/lib/actionResult'
import { NAME_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@/lib/authRules'
import { USERNAME_HINT, USERNAME_PATTERN } from '@/lib/username'

type As = 'student' | 'teacher'

/**
 * Account sign-up. `/signup` always makes a student account; only the separate
 * `/become-a-teacher` page passes as="teacher" (a student account with a pending teacher request).
 */
export function SignupForm({ as = 'student', next }: { as?: As; next: string | null }) {
  const { auth } = useServerActions()
  const [error, setError] = useState<string | null>(null)
  const [fields, setFields] = useState<FieldErrors>({})
  const [pending, setPending] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  // Bumped on every failed submit so focus moves even when the same errors come back
  const [attempt, setAttempt] = useState(0)

  // After a failed submit, move focus to the first invalid field (or the error message)
  useEffect(() => {
    if (!attempt) return
    const form = formRef.current
    const target =
      form?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      form?.querySelector<HTMLElement>('[role="alert"]')
    target?.focus()
  }, [attempt])

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const name = String(form.get('name') ?? '').trim()
    const username = String(form.get('username') ?? '')
      .trim()
      .toLowerCase()
    const password = String(form.get('password') ?? '')
    const confirm = String(form.get('confirm') ?? '')

    const local: FieldErrors = {}
    if (!name) local.name = 'Please enter your name.'
    else if (name.length > NAME_MAX_LENGTH)
      local.name = `Use at most ${NAME_MAX_LENGTH} characters.`
    if (!USERNAME_PATTERN.test(username)) local.username = USERNAME_HINT
    if (password.length < PASSWORD_MIN_LENGTH)
      local.password = `Use at least ${PASSWORD_MIN_LENGTH} characters.`
    if (confirm !== password) local.confirm = 'Passwords do not match.'
    setFields(local)
    setError(null)
    if (Object.keys(local).length) {
      setAttempt((n) => n + 1)
      return
    }

    setPending(true)
    let loggedIn = false
    try {
      // Creates the account, then logs it in
      const res = await unwrap(
        auth.signup({
          name,
          username,
          password,
          // A teacher sign-up is a student account with a pending teacher request
          teacherStatus: as === 'teacher' ? 'pending' : 'none',
        }),
      )
      loggedIn = res.loggedIn
    } catch (err) {
      if (err instanceof ApiError) {
        const f = { ...err.fields }
        if (f.username && /unique|already|registered/i.test(f.username)) {
          f.username = 'This username is taken. Try another one.'
        }
        setFields(f)
        setError(Object.keys(f).length ? 'Please fix the highlighted fields.' : err.message)
      } else {
        setError('Could not create your account.')
      }
      setPending(false)
      setAttempt((n) => n + 1)
      return
    }

    // Account exists but the login failed for some reason: send them to the login page
    window.location.assign(loggedIn ? (next ?? '/dashboard') : '/login?created=1')
  }

  const invalid = (k: string) =>
    fields[k] ? { 'aria-invalid': true, 'aria-describedby': `${k}-error` } : {}
  const err = (k: string) =>
    fields[k] ? (
      <span className="field-error" id={`${k}-error`}>
        {fields[k]}
      </span>
    ) : null

  return (
    <form className="form" onSubmit={onSubmit} noValidate ref={formRef}>
      {error ? (
        <div className="alert alert-error" role="alert" tabIndex={-1}>
          {error}
        </div>
      ) : null}

      <div className="field">
        <label htmlFor="name">Full name</label>
        <input
          className="input"
          id="name"
          name="name"
          autoComplete="name"
          maxLength={NAME_MAX_LENGTH}
          {...invalid('name')}
        />
        {err('name')}
      </div>
      <div className="field">
        <label htmlFor="username">Username</label>
        <input
          className="input"
          id="username"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          {...invalid('username')}
        />
        {err('username') ?? <span className="hint">{USERNAME_HINT}</span>}
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input
          className="input"
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          {...invalid('password')}
        />
        {err('password') ?? (
          <span className="hint">At least {PASSWORD_MIN_LENGTH} characters.</span>
        )}
      </div>
      <div className="field">
        <label htmlFor="confirm">Confirm password</label>
        <input
          className="input"
          id="confirm"
          name="confirm"
          type="password"
          autoComplete="new-password"
          {...invalid('confirm')}
        />
        {err('confirm')}
      </div>

      <button
        className="btn btn-primary btn-lg btn-pill btn-block"
        type="submit"
        disabled={pending}
      >
        {pending
          ? 'Creating account…'
          : as === 'teacher'
            ? 'Send teacher application'
            : 'Create student account'}
      </button>
      <p className="small muted">
        Already have an account?{' '}
        <Link
          className="link"
          href={
            as === 'teacher'
              ? '/login?next=/become-a-teacher'
              : next
                ? `/login?next=${encodeURIComponent(next)}`
                : '/login'
          }
        >
          Log in
        </Link>
      </p>
    </form>
  )
}
