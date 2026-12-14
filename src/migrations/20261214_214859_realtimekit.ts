import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`media\` ADD \`recording_id\` text;`)
  await db.run(sql`ALTER TABLE \`media\` ADD \`recording_duration\` numeric;`)
  await db.run(sql`CREATE INDEX \`media_recording_id_idx\` ON \`media\` (\`recording_id\`);`)
  await db.run(sql`ALTER TABLE \`_media_v\` ADD \`version_recording_id\` text;`)
  await db.run(sql`ALTER TABLE \`_media_v\` ADD \`version_recording_duration\` numeric;`)
  await db.run(sql`CREATE INDEX \`_media_v_version_version_recording_id_idx\` ON \`_media_v\` (\`version_recording_id\`);`)
  await db.run(sql`ALTER TABLE \`attendance\` ADD \`peer_id\` text;`)
  await db.run(sql`CREATE INDEX \`attendance_peer_id_idx\` ON \`attendance\` (\`peer_id\`);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX \`media_recording_id_idx\`;`)
  await db.run(sql`ALTER TABLE \`media\` DROP COLUMN \`recording_id\`;`)
  await db.run(sql`ALTER TABLE \`media\` DROP COLUMN \`recording_duration\`;`)
  await db.run(sql`DROP INDEX \`_media_v_version_version_recording_id_idx\`;`)
  await db.run(sql`ALTER TABLE \`_media_v\` DROP COLUMN \`version_recording_id\`;`)
  await db.run(sql`ALTER TABLE \`_media_v\` DROP COLUMN \`version_recording_duration\`;`)
  await db.run(sql`DROP INDEX \`attendance_peer_id_idx\`;`)
  await db.run(sql`ALTER TABLE \`attendance\` DROP COLUMN \`peer_id\`;`)
}
