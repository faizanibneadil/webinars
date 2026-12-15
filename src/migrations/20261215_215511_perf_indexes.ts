import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE INDEX \`users_role_idx\` ON \`users\` (\`role\`);`)
  await db.run(sql`CREATE INDEX \`users_teacher_status_idx\` ON \`users\` (\`teacher_status\`);`)
  await db.run(
    sql`CREATE INDEX \`media_show_to_students_idx\` ON \`media\` (\`show_to_students\`);`,
  )
  await db.run(
    sql`CREATE INDEX \`_media_v_version_version_show_to_students_idx\` ON \`_media_v\` (\`version_show_to_students\`);`,
  )
  await db.run(sql`CREATE INDEX \`courses_access_mode_idx\` ON \`courses\` (\`access_mode\`);`)
  await db.run(
    sql`CREATE INDEX \`courses_rels_users_path_idx\` ON \`courses_rels\` (\`users_id\`,\`path\`,\`parent_id\`);`,
  )
  await db.run(sql`CREATE INDEX \`webinars_access_mode_idx\` ON \`webinars\` (\`access_mode\`);`)
  await db.run(
    sql`CREATE INDEX \`webinars_rels_users_path_idx\` ON \`webinars_rels\` (\`users_id\`,\`path\`,\`parent_id\`);`,
  )
  await db.run(
    sql`CREATE INDEX \`webinar_student_leftAt_idx\` ON \`attendance\` (\`webinar_id\`,\`student_id\`,\`left_at\`);`,
  )
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX \`users_role_idx\`;`)
  await db.run(sql`DROP INDEX \`users_teacher_status_idx\`;`)
  await db.run(sql`DROP INDEX \`media_show_to_students_idx\`;`)
  await db.run(sql`DROP INDEX \`_media_v_version_version_show_to_students_idx\`;`)
  await db.run(sql`DROP INDEX \`courses_access_mode_idx\`;`)
  await db.run(sql`DROP INDEX \`courses_rels_users_path_idx\`;`)
  await db.run(sql`DROP INDEX \`webinars_access_mode_idx\`;`)
  await db.run(sql`DROP INDEX \`webinars_rels_users_path_idx\`;`)
  await db.run(sql`DROP INDEX \`webinar_student_leftAt_idx\`;`)
}
