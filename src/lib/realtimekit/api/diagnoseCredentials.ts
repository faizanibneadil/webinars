import { getRealtimeSettings } from './rtk'

/**
 * Explains an authentication failure without revealing secrets: is the token itself valid
 * (as a user token or an account token), and do the ids look right?
 */
export const diagnoseCredentials = async () => {
  const s = getRealtimeSettings()
  if (!s) return { configured: false }
  const check = async (url: string) => {
    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${s.apiToken}` } })
      const j = (await res.json().catch(() => ({}))) as { result?: { status?: string } }
      return { http: res.status, status: j.result?.status ?? null }
    } catch (err) {
      return { http: 0, status: String(err).slice(0, 100) }
    }
  }
  const base = 'https://api.cloudflare.com/client/v4'
  return {
    configured: true,
    userToken: await check(`${base}/user/tokens/verify`),
    accountToken: await check(`${base}/accounts/${s.accountId}/tokens/verify`),
    accountIdLooksRight: /^[0-9a-f]{32}$/.test(s.accountId),
    appIdLooksLikeUuid: /^[0-9a-f-]{36}$/i.test(s.appId),
    tokenLength: s.apiToken.length,
  }
}
