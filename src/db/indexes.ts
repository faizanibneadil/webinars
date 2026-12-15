import { index } from '@payloadcms/db-d1-sqlite/drizzle/sqlite-core'
import type { SQLiteSchemaHook } from '@payloadcms/db-d1-sqlite'

/**
 * Extra indexes Payload's field config can't express: the `_rels` tables of webinars and
 * courses are searched by (users_id, path) on every page view (the access scope's
 * "picked students" and "co-hosts" lists). Added to the drizzle schema, so dev push and
 * the migrations agree.
 */
export const relsIndexes: SQLiteSchemaHook = ({ extendTable, schema }) => {
  for (const name of ['webinars_rels', 'courses_rels'] as const) {
    const table = schema.tables[name]
    if (!table) continue
    extendTable({
      table,
      extraConfig: (t) => ({
        // Drizzle column keys: usersID = users_id, parent = parent_id
        [`${name}_users_path_idx`]: index(`${name}_users_path_idx`).on(t.usersID, t.path, t.parent),
      }),
    })
  }
  return schema
}
