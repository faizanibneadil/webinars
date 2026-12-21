// RealtimeKit webhooks: https://developers.cloudflare.com/realtime/realtimekit/webhooks/
// Each request body is signed with RSA-SHA256 (header `rtk-signature`, base64). The public key
// comes from RealtimeKit's well-known URL, or from REALTIMEKIT_WEBHOOK_PUBLIC_KEY when set.

const PUBLIC_KEY_URL = 'https://api.realtime.cloudflare.com/.well-known/webhooks.json'

let cachedKey: { pem: string; key: CryptoKey } | null = null

/** The fetched key PEM is kept for a while, so not every webhook calls the key URL. */
const KEY_TTL_MS = 10 * 60_000

let cachedPem: { pem: string; at: number } | null = null

/** For tests */
export const resetWebhookKeyCache = () => {
  cachedKey = null
  cachedPem = null
}

const pemToDer = (pem: string) => {
  const b64 = pem
    .replace(/\\n/g, '')
    .replace(/-----BEGIN PUBLIC KEY-----/, '')
    .replace(/-----END PUBLIC KEY-----/, '')
    .replace(/\s+/g, '')
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}

const loadPublicKeyPem = async (fresh = false): Promise<string> => {
  if (process.env.REALTIMEKIT_WEBHOOK_PUBLIC_KEY) return process.env.REALTIMEKIT_WEBHOOK_PUBLIC_KEY
  if (!fresh && cachedPem && Date.now() - cachedPem.at < KEY_TTL_MS) return cachedPem.pem
  const res = await fetch(PUBLIC_KEY_URL)
  if (!res.ok) throw new Error(`Could not fetch RealtimeKit webhook key (${res.status})`)
  const json = (await res.json()) as { data?: { publicKey?: string } }
  if (!json.data?.publicKey) throw new Error('RealtimeKit webhook key missing in response')
  cachedPem = { pem: json.data.publicKey, at: Date.now() }
  return json.data.publicKey
}

const getPublicKey = async (fresh = false): Promise<CryptoKey> => {
  const pem = await loadPublicKeyPem(fresh)
  if (cachedKey?.pem === pem) return cachedKey.key
  const key = await crypto.subtle.importKey(
    'spki',
    pemToDer(pem),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  )
  cachedKey = { pem, key }
  return key
}

export const verifyWebhookSignature = async (
  body: ArrayBuffer,
  signature: string | null,
): Promise<boolean> => {
  if (!signature) return false
  let sig: Uint8Array<ArrayBuffer>
  try {
    sig = Uint8Array.from(atob(signature.trim()), (c) => c.charCodeAt(0))
  } catch {
    return false
  }
  const key = await getPublicKey()
  if (await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, body)) return true
  // The cached key may be old (key rotation): check once more with a freshly fetched key
  if (process.env.REALTIMEKIT_WEBHOOK_PUBLIC_KEY || !cachedPem) return false
  if (Date.now() - cachedPem.at < 60_000) return false
  const freshKey = await getPublicKey(true)
  return crypto.subtle.verify('RSASSA-PKCS1-v1_5', freshKey, sig, body)
}
