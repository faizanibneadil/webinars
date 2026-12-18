/**
 * Per-IP limit on log in and sign-up attempts, run in the Worker before Next/Payload
 * (custom-worker.ts) for the REST/GraphQL API, and inside the login/sign-up server actions
 * (src/actions/auth.ts), which the Worker can't tell apart from other page requests. Uses
 * the Workers Rate Limiting binding LOGIN_RATE_LIMIT from wrangler.jsonc. When the binding is missing (local `pnpm dev`, tests) nothing is limited.
 *
 * This replaces Payload's per-account lockout, which let anyone lock any account.
 */
import { RATE_LIMITED_MESSAGE } from './authRules'

export type RateLimiter = { limit: (opts: { key: string }) => Promise<{ success: boolean }> }

/** Which kind of auth attempt a request is, or null when it isn't one we limit. */
export async function authAttemptKind(request: Request): Promise<'login' | 'signup' | null> {
  if (request.method !== 'POST') return null
  const path = new URL(request.url).pathname.replace(/\/+$/, '')
  if (path === '/api/users/login') return 'login'
  if (path === '/api/users' || path === '/api/users/first-register') return 'signup'
  if (path === '/api/graphql') {
    // GraphQL can log in too (loginUser mutation) or create users (createUser)
    const body = await request
      .clone()
      .text()
      .catch(() => '')
    if (/loginUser/i.test(body)) return 'login'
    if (/createUser/i.test(body)) return 'signup'
  }
  return null
}

/**
 * Counts one attempt of this kind from this IP. False when the IP is over the limit.
 * No limiter (local dev, tests) or a failing limiter never blocks.
 */
export async function allowAuthAttempt(
  kind: 'login' | 'signup',
  ip: string | null | undefined,
  limiter: RateLimiter | undefined,
): Promise<boolean> {
  if (!limiter) return true
  try {
    const { success } = await limiter.limit({ key: `${kind}:${ip || 'unknown'}` })
    return success
  } catch {
    // Never block logins because the limiter itself failed
    return true
  }
}

/**
 * Returns a 429 Response when this IP made too many attempts, otherwise null.
 * Login and sign-up have separate counters so a busy sign-up day can't block logins.
 */
export async function checkAuthRateLimit(
  request: Request,
  limiter: RateLimiter | undefined,
): Promise<Response | null> {
  if (!limiter) return null
  const kind = await authAttemptKind(request)
  if (!kind) return null
  if (await allowAuthAttempt(kind, request.headers.get('cf-connecting-ip'), limiter)) return null
  return Response.json(
    { errors: [{ message: RATE_LIMITED_MESSAGE }] },
    { status: 429, headers: { 'Retry-After': '60' } },
  )
}
