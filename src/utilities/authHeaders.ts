/**
 * The request headers for Payload's auth, from Next's `headers()`. A same-origin `Origin`
 * header is left out: server action requests (POST to the page URL) send one, and Payload
 * only accepts the login cookie when that Origin is in its CSRF list, which a Preview's
 * workers.dev URL or a local dev port can't be in. Without it Payload checks Sec-Fetch-Site
 * (same-origin) instead. Next itself refuses server actions whose Origin doesn't match the
 * host, and a cross-site Origin is kept, so Payload still refuses those.
 */
export const authHeaders = (incoming: Headers): Headers => {
  const origin = incoming.get('origin')
  if (!origin) return incoming
  const host = (incoming.get('x-forwarded-host') || incoming.get('host'))?.split(',')[0].trim()
  let originHost: string | null = null
  try {
    originHost = new URL(origin).host
  } catch {
    return incoming
  }
  if (!host || originHost !== host) return incoming
  const headers = new Headers(incoming)
  headers.delete('origin')
  return headers
}
