// A stand-in for `next/headers` so server actions can run in vitest (no Next request).
// Use in a spec file:
//
//   vi.mock('next/headers', async () => (await import('../helpers/nextHeaders')).nextHeadersMock)
//   vi.mock('next/headers.js', async () => (await import('../helpers/nextHeaders')).nextHeadersMock)
//
// then `actAs(token)` before calling an action.

type CookieOptions = { expires?: Date; maxAge?: number; httpOnly?: boolean; sameSite?: string }
type SetCookie = { name: string; value: string; options: CookieOptions }

export const fakeRequest = {
  headers: new Headers(),
  /** Cookies the code under test set, in order */
  setCookies: [] as SetCookie[],
}

const cookieStore = {
  get: (name: string) => {
    const value = cookieMap().get(name)
    return value === undefined ? undefined : { name, value }
  },
  getAll: () => [...cookieMap()].map(([name, value]) => ({ name, value })),
  has: (name: string) => cookieMap().has(name),
  set: (name: string, value: string, options: CookieOptions = {}) => {
    fakeRequest.setCookies.push({ name, value, options })
  },
  delete: (name: string) => {
    fakeRequest.setCookies.push({ name, value: '', options: { maxAge: 0 } })
  },
}

const cookieMap = () =>
  new Map(
    (fakeRequest.headers.get('cookie') || '')
      .split(/; */)
      .filter(Boolean)
      .map((pair) => {
        const i = pair.indexOf('=')
        return [pair.slice(0, i), pair.slice(i + 1)] as [string, string]
      }),
  )

export const nextHeadersMock = {
  headers: async () => fakeRequest.headers,
  cookies: async () => cookieStore,
  draftMode: async () => ({ isEnabled: false }),
}

/**
 * The next action call comes from a browser with this login token (or logged out), as a
 * same-origin server action POST (Origin = host) unless `origin` says otherwise.
 */
export const actAs = (
  token: string | null,
  opts: { origin?: string; host?: string; ip?: string } = {},
) => {
  const host = opts.host ?? 'preview.example.workers.dev'
  const headers = new Headers({
    host,
    origin: opts.origin ?? `https://${host}`,
    'sec-fetch-site': opts.origin ? 'cross-site' : 'same-origin',
    'x-forwarded-proto': 'https',
  })
  if (token) headers.set('cookie', `payload-token=${token}`)
  if (opts.ip) headers.set('cf-connecting-ip', opts.ip)
  fakeRequest.headers = headers
  fakeRequest.setCookies = []
}
