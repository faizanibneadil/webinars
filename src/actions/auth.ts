'use server'

import config from '@payload-config'
import { getCloudflareContext } from '@opennextjs/cloudflare'
import { cookies, headers as getHeaders } from 'next/headers'
import { getPayload, logoutOperation } from 'payload'
import { clearAuthCookie, login } from 'payload/auth'

import { type ActionResult, fail, ok } from '@/lib/actionResult'
import { LOCKED_MESSAGE, LOGIN_FAILED_MESSAGE, RATE_LIMITED_MESSAGE } from '@/lib/authRules'
import { allowAuthAttempt, type RateLimiter } from '@/lib/loginRateLimit'

import { actionRequest, toActionError } from './context'

// Log in, sign up and log out. The cookie is the same one POST /api/users/login sets
// (Payload builds it from the Users auth config: HTTP-only, SameSite=Lax, Secure in
// production, 7 days). `login` is Payload's server function, the one @payloadcms/next/auth
// wraps, given a cookie writer for Next's cookies().

type ServerAdapter = Parameters<typeof login>[0]['serverAdapter']

/** Writes cookies with Next's cookies() (the only part of the adapter login/logout use) */
const cookieAdapter = {
  setCookie: async (name: string, value: string, options: object): Promise<void> => {
    ;(await cookies()).set(name, value, options)
  },
  getHeaders: () => getHeaders(),
} as unknown as ServerAdapter

/** The Worker's rate limit binding, or undefined outside a Worker (local dev, tests). */
const loginLimiter = (): RateLimiter | undefined => {
  try {
    return (getCloudflareContext().env as { LOGIN_RATE_LIMIT?: RateLimiter }).LOGIN_RATE_LIMIT
  } catch {
    return undefined
  }
}

/** Per-IP limit, as custom-worker.ts applies it to /api/users/login and /api/users */
const overLimit = async (kind: 'login' | 'signup'): Promise<boolean> => {
  const ip = (await getHeaders()).get('cf-connecting-ip')
  return !(await allowAuthAttempt(kind, ip, loginLimiter()))
}

const RATE_LIMITED = fail(429, RATE_LIMITED_MESSAGE)

/** Logs in and sets the auth cookie. Wrong username or password: 401, one text for both. */
const logIn = async (username: string, password: string): Promise<ActionResult<null>> => {
  if (!username || !password) return fail(401, LOGIN_FAILED_MESSAGE)
  try {
    await login({ collection: 'users', config, username, password, serverAdapter: cookieAdapter })
    return ok(null)
  } catch (err) {
    // Same texts as the Users afterError hook gives the REST login
    const name = (err as { name?: string })?.name
    if (name === 'AuthenticationError') return fail(401, LOGIN_FAILED_MESSAGE)
    if (name === 'LockedAuth') return fail(429, LOCKED_MESSAGE)
    return toActionError(await getPayload({ config }), err)
  }
}

export async function loginAction(input: {
  username: string
  password: string
}): Promise<ActionResult<null>> {
  if (await overLimit('login')) return RATE_LIMITED
  return logIn(
    String(input?.username ?? '')
      .trim()
      .toLowerCase(),
    String(input?.password ?? ''),
  )
}

/**
 * Creates an account (always a student; teacherStatus 'pending' asks to teach, the Users
 * hook enforces both) and logs it in. `loggedIn: false` when the account exists but the
 * login failed (the form then sends the person to the login page).
 */
export async function signupAction(input: {
  name: string
  username: string
  password: string
  teacherStatus?: 'none' | 'pending'
}): Promise<ActionResult<{ loggedIn: boolean }>> {
  if (await overLimit('signup')) return RATE_LIMITED
  const username = String(input?.username ?? '')
    .trim()
    .toLowerCase()
  const password = String(input?.password ?? '')
  const req = await actionRequest().catch((): null => null)
  if (!req) return fail(500, 'Something went wrong.')
  try {
    await req.payload.create({
      collection: 'users',
      data: {
        name: String(input?.name ?? '').trim(),
        username,
        password,
        teacherStatus: input?.teacherStatus === 'pending' ? 'pending' : 'none',
      } as never,
      depth: 0,
      overrideAccess: false,
      user: req.user ?? undefined,
      req,
    })
  } catch (err) {
    return toActionError(req.payload, err)
  }
  if (await overLimit('login')) return ok({ loggedIn: false })
  const loggedIn = await logIn(username, password)
  return ok({ loggedIn: loggedIn.ok === true })
}

/** Ends this session and expires the cookie. Never fails for the person. */
export async function logoutAction(): Promise<ActionResult<null>> {
  const req = await actionRequest().catch((): null => null)
  const users = req?.payload.collections.users
  if (req?.user && users) {
    await logoutOperation({ collection: users, req }).catch((err: unknown) =>
      req.payload.logger.warn({ err: String(err), msg: 'Logout failed' }),
    )
  }
  const payload = req?.payload ?? (await getPayload({ config }))
  const authConfig = payload.collections.users?.config.auth
  if (authConfig) {
    await clearAuthCookie({
      authConfig,
      cookiePrefix: payload.config.cookiePrefix,
      serverAdapter: cookieAdapter,
    })
  }
  return ok(null)
}
