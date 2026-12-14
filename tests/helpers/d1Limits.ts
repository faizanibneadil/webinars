import type { Payload } from 'payload'

/** Most bound parameters seen in one statement since the last reset */
export const d1Stats = { maxParams: 0 }

const LIMIT = 100

/**
 * Cloudflare D1 allows at most 100 bound parameters per statement, but the local
 * emulator does not enforce it. This wraps the D1 binding so tests fail like production would.
 */
export const enforceD1Limits = (payload: Payload) => {
  const session = (payload.db as any).drizzle?.session
  if (!session?.client || session.__d1LimitsEnforced) return
  const client = session.client
  const wrapStmt = (stmt: any, query: string): any =>
    new Proxy(stmt, {
      get(target, prop) {
        if (prop === 'bind') {
          return (...params: unknown[]) => {
            d1Stats.maxParams = Math.max(d1Stats.maxParams, params.length)
            if (params.length > LIMIT) {
              throw new Error(
                `D1 limit: ${params.length} bound parameters (max ${LIMIT}): ${query}`,
              )
            }
            return target.bind(...params)
          }
        }
        const value = target[prop]
        return typeof value === 'function' ? value.bind(target) : value
      },
    })
  const wrapped = new Proxy(client, {
    get(target, prop) {
      if (prop === 'prepare') return (query: string) => wrapStmt(target.prepare(query), query)
      const value = target[prop]
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  session.client = wrapped
  session.__d1LimitsEnforced = true
}
