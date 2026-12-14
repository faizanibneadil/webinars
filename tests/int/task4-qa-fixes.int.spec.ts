import { getPayload, handleEndpoints, Payload } from 'payload'
import config from '@/payload.config'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  LOGIN_FAILED_MESSAGE,
  NAME_MAX_LENGTH,
  RATE_LIMITED_MESSAGE,
  SESSION_SECONDS,
} from '@/lib/authRules'
import { authAttemptKind, checkAuthRateLimit, type RateLimiter } from '@/lib/loginRateLimit'

const prefix = `t4qa_${Date.now()}_`
let payload: Payload
const created: number[] = []

const BASE = 'http://localhost:3000'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any

/** Runs a request through Payload's REST API, like the /api route does. */
const rest = (path: string, init: RequestInit = {}) =>
  handleEndpoints({
    config,
    request: new Request(`${BASE}/api${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    }),
  })

const signUp = async (data: Record<string, unknown>) => {
  const user = await payload.create({ collection: 'users', data: data as never })
  created.push(user.id)
  return user
}

describe('Task 4 QA fixes', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
  })

  afterAll(async () => {
    for (const id of created) {
      await payload.delete({ collection: 'users', id, overrideAccess: true }).catch(() => {})
    }
  })

  describe('M1: no per-account lockout, clear login errors', () => {
    it('many wrong passwords do not lock the account', async () => {
      const user = await signUp({ username: prefix + 'teach', password: 'password123' })
      for (let i = 0; i < 7; i++) {
        await expect(
          payload.login({
            collection: 'users',
            data: { username: user.username!, password: 'wrong-pass' },
          }),
        ).rejects.toThrow()
      }
      const res = await payload.login({
        collection: 'users',
        data: { username: user.username!, password: 'password123' },
      })
      expect(res.user?.id).toBe(user.id)
    })

    it('wrong password and unknown username give the same message (L4)', async () => {
      await signUp({ username: prefix + 'same', password: 'password123' })
      const wrong = await rest('/users/login', {
        method: 'POST',
        body: JSON.stringify({ username: prefix + 'same', password: 'nope-nope' }),
      })
      const unknown = await rest('/users/login', {
        method: 'POST',
        body: JSON.stringify({ username: prefix + 'nobody', password: 'nope-nope' }),
      })
      expect(wrong.status).toBe(401)
      expect(unknown.status).toBe(401)
      const a: Json = await wrong.json()
      const b: Json = await unknown.json()
      expect(a).toEqual(b)
      expect(a.errors[0].message).toBe(LOGIN_FAILED_MESSAGE)
    })

    it('Payload lockout is switched off in the config', async () => {
      const users = payload.collections.users.config
      expect(users.auth.maxLoginAttempts).toBe(0)
    })
  })

  describe('M1: per-IP rate limit (Worker)', () => {
    const req = (path: string, body?: string, ip = '1.2.3.4', method = 'POST') =>
      new Request(`${BASE}${path}`, {
        method,
        body,
        headers: { 'cf-connecting-ip': ip },
      })

    it('knows which requests are log in / sign-up attempts', async () => {
      expect(await authAttemptKind(req('/api/users/login', '{}'))).toBe('login')
      expect(await authAttemptKind(req('/api/users/login/', '{}'))).toBe('login')
      expect(await authAttemptKind(req('/api/users', '{}'))).toBe('signup')
      expect(await authAttemptKind(req('/api/users/first-register', '{}'))).toBe('signup')
      expect(
        await authAttemptKind(req('/api/graphql', '{"query":"mutation { loginUser(x) }"}')),
      ).toBe('login')
      expect(await authAttemptKind(req('/api/graphql', '{"query":"{ Users { docs { id } } }"}'))).toBe(
        null,
      )
      expect(await authAttemptKind(req('/api/users/me', undefined, '1.2.3.4', 'GET'))).toBe(null)
      expect(await authAttemptKind(req('/api/webinars', '{}'))).toBe(null)
    })

    it('blocks an IP after the limit, per IP and per kind', async () => {
      const counts = new Map<string, number>()
      const limiter: RateLimiter = {
        async limit({ key }) {
          const n = (counts.get(key) ?? 0) + 1
          counts.set(key, n)
          return { success: n <= 3 }
        },
      }
      for (let i = 0; i < 3; i++) {
        expect(await checkAuthRateLimit(req('/api/users/login', '{}'), limiter)).toBeNull()
      }
      const blocked = await checkAuthRateLimit(req('/api/users/login', '{}'), limiter)
      expect(blocked?.status).toBe(429)
      expect(((await blocked!.json()) as Json).errors[0].message).toBe(RATE_LIMITED_MESSAGE)
      // Another IP, and sign-ups from the same IP, are not affected
      expect(await checkAuthRateLimit(req('/api/users/login', '{}', '5.6.7.8'), limiter)).toBeNull()
      expect(await checkAuthRateLimit(req('/api/users', '{}'), limiter)).toBeNull()
      expect(counts.get('login:1.2.3.4')).toBe(4)
    })

    it('does nothing without the binding, and never blocks if the limiter fails', async () => {
      expect(await checkAuthRateLimit(req('/api/users/login', '{}'), undefined)).toBeNull()
      const broken: RateLimiter = {
        limit: async () => {
          throw new Error('down')
        },
      }
      expect(await checkAuthRateLimit(req('/api/users/login', '{}'), broken)).toBeNull()
    })
  })

  describe('M2: name length', () => {
    it(`rejects a name longer than ${NAME_MAX_LENGTH} characters`, async () => {
      await expect(
        signUp({ username: prefix + 'long', password: 'password123', name: 'x'.repeat(241) }),
      ).rejects.toThrow()
    })

    it(`accepts a name of ${NAME_MAX_LENGTH} characters`, async () => {
      const user = await signUp({
        username: prefix + 'ok80',
        password: 'password123',
        name: 'y'.repeat(NAME_MAX_LENGTH),
      })
      expect(user.name).toHaveLength(NAME_MAX_LENGTH)
    })
  })

  describe('Low issues', () => {
    it('L1/L6: secure cookie in production, 7-day session', () => {
      const { auth } = payload.collections.users.config
      expect(auth.tokenExpiration).toBe(SESSION_SECONDS)
      expect(auth.cookies.sameSite).toBe('Lax')
      // Tests don't run with NODE_ENV=production
      expect(auth.cookies.secure).toBe(process.env.NODE_ENV === 'production')
    })

    it('L2: CSRF allowlist has the production origin only (plus localhost in dev)', () => {
      expect(payload.config.csrf).toContain('https://webinars.devslix.com')
      expect(payload.config.csrf).not.toContain('https://evil.example')
    })

    it('L2: a cookie request from another origin gets no user', async () => {
      await signUp({ username: prefix + 'csrf', password: 'password123' })
      const login = await rest('/users/login', {
        method: 'POST',
        body: JSON.stringify({ username: prefix + 'csrf', password: 'password123' }),
      })
      const { token }: Json = await login.json()
      expect(token).toBeTruthy()
      const me = (origin: string) =>
        rest('/users/me', {
          method: 'GET',
          headers: { Cookie: `payload-token=${token}`, Origin: origin },
        }).then((r) => r.json() as Promise<Json>)
      expect((await me('https://webinars.devslix.com')).user?.username).toBe(prefix + 'csrf')
      expect((await me('https://evil.example')).user).toBeFalsy()
    })

    it('L3: public sign-up needs at least 8 characters', async () => {
      await expect(signUp({ username: prefix + 'short', password: 'abc' })).rejects.toThrow(
        /password/i,
      )
    })

    it('L3: a user cannot change their password to a short one', async () => {
      const user = await signUp({ username: prefix + 'chg', password: 'password123' })
      await expect(
        payload.update({
          collection: 'users',
          id: user.id,
          data: { password: 'abc' } as never,
          user,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
    })

    it('L3: admins (server code) can still set any password', async () => {
      const user = await payload.create({
        collection: 'users',
        data: { username: prefix + 'adm', password: 'abc' } as never,
        overrideAccess: true,
        context: { allowRoleChange: true },
      })
      created.push(user.id)
      expect(user.id).toBeTruthy()
    })

    it('L5: public sign-up ignores an email field', async () => {
      const user = await signUp({
        username: prefix + 'mail',
        password: 'password123',
        email: `${prefix}someone@example.com`,
      })
      const fresh = await payload.findByID({
        collection: 'users',
        id: user.id,
        overrideAccess: true,
      })
      expect(fresh.email ?? null).toBeNull()
    })

    it('L5: a user cannot set their own email later', async () => {
      const user = await signUp({ username: prefix + 'mail2', password: 'password123' })
      await payload.update({
        collection: 'users',
        id: user.id,
        data: { email: `${prefix}other@example.com` } as never,
        user,
        overrideAccess: false,
      })
      const fresh = await payload.findByID({
        collection: 'users',
        id: user.id,
        overrideAccess: true,
      })
      expect(fresh.email ?? null).toBeNull()
    })
  })
})
