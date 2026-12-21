import type { PayloadRequest } from 'payload'

type D1Statement = {
  bind: (...args: unknown[]) => D1Statement
  first: <T = Record<string, unknown>>() => Promise<T | null>
  run: () => Promise<{ meta?: { changes?: number } }>
}

export type D1Like = { prepare: (sql: string) => D1Statement }

/**
 * The raw D1 binding, for the few hot paths where one SQL statement replaces many Payload
 * calls. Null outside the Worker (scripts, some tests): callers then fall back to Payload.
 */
export const d1Of = (req: PayloadRequest) =>
  (req.payload.config.custom as { d1?: D1Like } | undefined)?.d1 ?? null
