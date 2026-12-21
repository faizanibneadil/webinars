import type { R2Like } from './bindings'

export const httpMetadata = { contentType: 'video/mp4' }

export class DownloadError extends Error {
  status: number
  constructor(status: number) {
    super(`Recording download failed (${status})`)
    this.status = status
  }
}

export const download = async (url: string, range?: [number, number]) => {
  const res = await fetch(url, range ? { headers: { Range: `bytes=${range[0]}-${range[1]}` } } : {})
  if (!res.ok || !res.body) {
    await res.body?.cancel().catch(() => {})
    throw new DownloadError(res.status)
  }
  return res
}

/** A stream with a known length (Workers need it to upload a stream to R2). */
export const sizedBody = async (res: Response, length: number): Promise<any> => {
  const FLS = (globalThis as any).FixedLengthStream
  if (FLS && length > 0) {
    const { readable, writable } = new FLS(length)
    void res.body!.pipeTo(writable).catch(() => {})
    return readable
  }
  return res.arrayBuffer()
}

/** Total size from `Content-Range: bytes 0-0/12345`, or from Content-Length. */
export const totalFrom = (res: Response): number | null => {
  const range = res.headers.get('content-range')
  const total = range?.match(/\/(\d+)\s*$/)?.[1]
  if (total) return Number(total)
  const len = Number(res.headers.get('content-length'))
  return res.status === 200 && len > 0 ? len : null
}

/** Copies the whole file in one request (small files, or the server ignores Range). */
export const copyWhole = async (
  bucket: R2Like,
  key: string,
  res: Response,
  size: number | null,
) => {
  const length = Number(res.headers.get('content-length')) || size || 0
  const body = await sizedBody(res, length)
  await bucket.put(key, body, { httpMetadata })
  const stored = await bucket.head(key)
  return stored?.size ?? length
}
