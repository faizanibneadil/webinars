import type { PayloadRequest } from 'payload'

import { REQUEST_MEMO_KEY } from './rememberForRequest'

/** Clears the cached scope, e.g. after an enrollment changes inside the same request */
export const clearAccessScope = (req: PayloadRequest) => {
  ;(req.context?.[REQUEST_MEMO_KEY] as Map<string, unknown> | undefined)?.clear()
}
