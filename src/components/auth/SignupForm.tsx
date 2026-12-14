'use client'

import Link from 'next/link'
import React, { useState } from 'react'

import { api, ApiError, type FieldErrors } from '@/lib/api'
import { USERNAME_HINT, USERNAME_PATTERN } from '@/lib/username'

type As = 'student' | 'teacher'

export function SignupForm({ initialAs, next }: { initialAs: As; next: string | null }) {
  const [as, setAs] = useState<As>(initialAs)
  const [error, setError] = useState<string | null>(null)
  const [fields, setFields] = useState<FieldErrors>({})
  const [pending, setPending] = useState(false)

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
    if (!USERNAME_PATTERN.test(username)) local.username = USERNAME_HINT
    if (password.length < 8) local.password = 'Use at least 8 characters.'
    if (confirm !== password) local.confirm = 'Passwords do not match.'
    setFields(local)
    setError(null)
    if (Object.keys(local).length) return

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
    <form className="form" onSubmit={onSubmit} noValidate>
      {error ? (
        <div className="alert alert-error" role="alert">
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
        <input className="input" id="name" name="name" autoComplete="name" {...invalid('name')} />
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
        {err('password') ?? <span className="hint">At least 8 characters.</span>}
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

      <button className="btn btn-primary btn-block" type="submit" disabled={pending}>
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
