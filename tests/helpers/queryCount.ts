import type { Payload } from 'payload'

/**
 * Counts the SQL statements Payload sends to D1. Wraps the D1 client the same way
 * tests/helpers/d1Limits.ts does (it can be stacked on top of it), so every executed
 * statement is counted: prepared statements run through all/raw/first/run, plus every
 * statement of a batch.
 *
 *   installQueryCounter(payload)
 *   const { count, result } = await countQueries(() => loadSomething())
 *
 * Counting is global (one counter), so measure one flow at a time.
 */
export type QueryLog = { count: number; sql: string[] }

let active: QueryLog | null = null

const record = (sql: string) => {
  if (!active) return
  active.count += 1
  active.sql.push(sql)
}

const EXEC = new Set(['all', 'raw', 'first', 'run'])

export const installQueryCounter = (payload: Payload) => {
  const session = (payload.db as any).drizzle?.session
  if (!session?.client) throw new Error('No D1 client to count queries on')
  if (session.__queryCounter) return
  const client = session.client
  const sqlOf = new WeakMap<object, string>()

  const wrapStmt = (stmt: any, sql: string): any => {
    const proxy: any = new Proxy(stmt, {
      get(target, prop) {
        if (prop === 'bind') {
          return (...params: unknown[]) => wrapStmt(target.bind(...params), sql)
        }
        const value = target[prop]
        if (typeof value !== 'function') return value
        if (typeof prop === 'string' && EXEC.has(prop)) {
          return (...args: unknown[]) => {
            record(sql)
            return value.apply(target, args)
          }
        }
        return value.bind(target)
      },
    })
    sqlOf.set(proxy, sql)
    return proxy
  }

  session.client = new Proxy(client, {
    get(target, prop) {
      if (prop === 'prepare') return (sql: string) => wrapStmt(target.prepare(sql), sql)
      if (prop === 'batch') {
        return (stmts: any[]) => {
          for (const s of stmts) record(sqlOf.get(s) ?? '(batch)')
          return target.batch(stmts)
        }
      }
      const value = target[prop]
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  session.__queryCounter = true
}

/** Runs `fn` and returns how many D1 statements it executed (and the SQL, for debugging). */
export const countQueries = async <T>(
  fn: () => Promise<T>,
): Promise<{ count: number; sql: string[]; result: T }> => {
  if (active) throw new Error('countQueries cannot be nested')
  const log: QueryLog = { count: 0, sql: [] }
  active = log
  try {
    const result = await fn()
    return { ...log, result }
  } finally {
    active = null
  }
}
