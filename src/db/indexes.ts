import { sql } from '@payloadcms/db-d1-sqlite/drizzle'
import { index, uniqueIndex } from '@payloadcms/db-d1-sqlite/drizzle/sqlite-core'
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

/**
 * One enrollment per student per course/class, enforced by the database so parallel requests
 * can't slip past the check in enforceEnrollment. Rows in the trash don't count: a student who
 * took a request back can ask again. (SQLite treats NULLs as distinct, so course rows don't
 * clash on the empty webinar column and vice versa.)
 */
export const enrollmentIndexes: SQLiteSchemaHook = ({ extendTable, schema }) => {
  const table = schema.tables.enrollments
  if (!table) return schema
  extendTable({
    table,
    extraConfig: (t) => ({
      enrollments_one_per_webinar_idx: uniqueIndex('enrollments_one_per_webinar_idx')
        .on(t.student, t.webinar)
        .where(sql`deleted_at IS NULL`),
      enrollments_one_per_course_idx: uniqueIndex('enrollments_one_per_course_idx')
        .on(t.student, t.course)
        .where(sql`deleted_at IS NULL`),
    }),
  })
  return schema
}
