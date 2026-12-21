import type { PayloadRequest } from 'payload'

/*
 * Per-request memo. It lives in `req.context` (one Map, shared by reference): Payload hands
 * access functions proxies of the request and copies `req.context` on nested calls, but
 * all of them keep pointing at the same Map. It stores the PROMISE (not the result), so
 * access functions that Payload runs at the same time share one computation instead of
 * each starting their own (a "cache stampede").
 */
export const REQUEST_MEMO_KEY = '__accessMemo'

const memoOf = (req: PayloadRequest): Map<string, Promise<unknown>> => {
  if (!req.context) req.context = {}
  let map = req.context[REQUEST_MEMO_KEY] as Map<string, Promise<unknown>> | undefined
  if (!map) {
    map = new Map()
    req.context[REQUEST_MEMO_KEY] = map
  }
  return map
}

export const rememberForRequest = <T>(
  req: PayloadRequest,
  key: string,
  load: () => Promise<T>,
): Promise<T> => {
  const map = memoOf(req)
  const hit = map.get(key) as Promise<T> | undefined
  if (hit) return hit
  const promise = load()
  map.set(key, promise)
  // A failed load is not kept: the next caller tries again
  promise.catch(() => {
    if (map.get(key) === promise) map.delete(key)
  })
  return promise
}
