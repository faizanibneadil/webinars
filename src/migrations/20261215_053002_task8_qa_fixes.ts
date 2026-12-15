// Task 8 QA fixes: users.teacher_requested_at (orders the teacher waiting list, QA L2).
// The new teacherStatus option "removed" (QA L1) is plain text in SQLite: no change needed.
import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`users\` ADD \`teacher_requested_at\` text;`)
  await db.run(
    sql`CREATE INDEX \`users_teacher_requested_at_idx\` ON \`users\` (\`teacher_requested_at\`);`,
  )
  // People already waiting keep their place: best guess is their last update
  await db.run(
    sql`UPDATE \`users\` SET \`teacher_requested_at\` = \`updated_at\` WHERE \`teacher_status\` = 'pending';`,
  )
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX \`users_teacher_requested_at_idx\`;`)
  await db.run(sql`ALTER TABLE \`users\` DROP COLUMN \`teacher_requested_at\`;`)
}
