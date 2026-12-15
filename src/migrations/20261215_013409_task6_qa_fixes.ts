import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'

// Before the unique indexes: drop duplicate enrollments made by parallel requests (Task 6
// QA M2). Per student and course/class keep one row: approved first, then rejected, then
// the oldest pending one.
const dedupe = (column: 'webinar_id' | 'course_id') =>
  sql.raw(`DELETE FROM \`enrollments\` WHERE \`${column}\` IS NOT NULL AND \`id\` NOT IN (
    SELECT \`id\` FROM (
      SELECT \`id\`, ROW_NUMBER() OVER (
        PARTITION BY \`student_id\`, \`${column}\`
        ORDER BY CASE \`status\` WHEN 'approved' THEN 0 WHEN 'rejected' THEN 1 ELSE 2 END, \`id\`
      ) AS \`rn\`
      FROM \`enrollments\` WHERE \`${column}\` IS NOT NULL
    ) WHERE \`rn\` = 1
  );`)

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(dedupe('webinar_id'))
  await db.run(dedupe('course_id'))
  await db.run(
    sql`CREATE UNIQUE INDEX \`student_webinar_idx\` ON \`enrollments\` (\`student_id\`,\`webinar_id\`);`,
  )
  await db.run(
    sql`CREATE UNIQUE INDEX \`student_course_idx\` ON \`enrollments\` (\`student_id\`,\`course_id\`);`,
  )
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX \`student_webinar_idx\`;`)
  await db.run(sql`DROP INDEX \`student_course_idx\`;`)
}
