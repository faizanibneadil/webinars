'use client'

import Link from 'next/link'
import React, { useEffect, useRef, useState } from 'react'

import { api, ApiError, type FieldErrors } from '@/lib/api'
import { NAME_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@/lib/authRules'
import { USERNAME_HINT, USERNAME_PATTERN } from '@/lib/username'

type As = 'student' | 'teacher'

export function SignupForm({ initialAs, next }: { initialAs: As; next: string | null }) {
  const [as, setAs] = useState<As>(initialAs)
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
    try {
      await api('/users', {
        method: 'POST',
        body: {
          name,
          username,
          password,
          // A teacher sign-up is a student account with a pending teacher request
          teacherStatus: as === 'teacher' ? 'pending' : 'none',
        },
      })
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

    try {
      await api('/users/login', { method: 'POST', body: { username, password } })
      window.location.assign(next ?? '/dashboard')
    } catch {
      // Account exists, login failed for some reason: send them to the login page
      window.location.assign('/login?created=1')
    }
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
        <span className="label" id="as-label">
          I want to
        </span>
        <div className="segmented block" role="radiogroup" aria-labelledby="as-label">
          <label>
            <input
              type="radio"
              name="as"
              value="student"
              checked={as === 'student'}
              onChange={() => setAs('student')}
            />
            Learn
          </label>
          <label>
            <input
              type="radio"
              name="as"
              value="teacher"
              checked={as === 'teacher'}
              onChange={() => setAs('teacher')}
            />
            Teach
          </label>
        </div>
        {as === 'teacher' ? (
          <div className="alert alert-warning" style={{ marginTop: '0.5rem' }}>
            Teacher accounts need admin approval. Until then you can use the site as a student.
          </div>
        ) : null}
      </div>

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
            ? 'Create teacher account'
            : 'Create student account'}
      </button>
      <p className="small muted">
        Already have an account?{' '}
        <Link className="link" href={next ? `/login?next=${encodeURIComponent(next)}` : '/login'}>
          Log in
        </Link>
      </p>
    </form>
  )
}
