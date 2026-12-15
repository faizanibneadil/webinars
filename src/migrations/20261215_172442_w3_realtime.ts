import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`realtime_participants\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`key\` text NOT NULL,
  	\`webinar_id\` numeric NOT NULL,
  	\`user_id\` numeric NOT NULL,
  	\`user_stamp\` text,
  	\`meeting_id\` text NOT NULL,
  	\`participant_id\` text NOT NULL,
  	\`preset\` text NOT NULL,
  	\`token\` text,
  	\`expires_on\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`realtime_participants_key_idx\` ON \`realtime_participants\` (\`key\`);`)
  await db.run(sql`CREATE INDEX \`realtime_participants_webinar_id_idx\` ON \`realtime_participants\` (\`webinar_id\`);`)
  await db.run(sql`CREATE INDEX \`realtime_participants_updated_at_idx\` ON \`realtime_participants\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`realtime_participants_created_at_idx\` ON \`realtime_participants\` (\`created_at\`);`)
  // W3: attendance.peer_id becomes unique (webhooks insert ON CONFLICT(peer_id) DO NOTHING).
  // Existing duplicates (same peer id from repeated webhooks) are merged first: the oldest row
  // is kept and takes the latest leave time of its duplicates.
  await db.run(sql`UPDATE \`attendance\` SET \`peer_id\` = NULL WHERE \`peer_id\` = '';`)
  await db.run(sql`UPDATE \`attendance\` SET \`left_at\` = (
      SELECT MAX(d.\`left_at\`) FROM \`attendance\` d WHERE d.\`peer_id\` = \`attendance\`.\`peer_id\`
    )
    WHERE \`peer_id\` IS NOT NULL AND \`id\` IN (
      SELECT MIN(\`id\`) FROM \`attendance\` WHERE \`peer_id\` IS NOT NULL
      GROUP BY \`peer_id\` HAVING COUNT(*) > 1
    );`)
  await db.run(sql`DELETE FROM \`attendance\` WHERE \`peer_id\` IS NOT NULL AND \`id\` NOT IN (
      SELECT MIN(\`id\`) FROM \`attendance\` WHERE \`peer_id\` IS NOT NULL GROUP BY \`peer_id\`
    );`)
  await db.run(sql`DROP INDEX \`attendance_peer_id_idx\`;`)
  await db.run(sql`CREATE UNIQUE INDEX \`attendance_peer_id_idx\` ON \`attendance\` (\`peer_id\`);`)
  await db.run(sql`ALTER TABLE \`payload_locked_documents_rels\` ADD \`realtime_participants_id\` integer REFERENCES realtime_participants(id);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_realtime_participants_id_idx\` ON \`payload_locked_documents_rels\` (\`realtime_participants_id\`);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP TABLE \`realtime_participants\`;`)
  await db.run(sql`PRAGMA foreign_keys=OFF;`)
  await db.run(sql`CREATE TABLE \`__new_payload_locked_documents_rels\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`order\` integer,
  	\`parent_id\` integer NOT NULL,
  	\`path\` text NOT NULL,
  	\`users_id\` integer,
  	\`media_id\` integer,
  	\`courses_id\` integer,
  	\`webinars_id\` integer,
  	\`enrollments_id\` integer,
  	\`attendance_id\` integer,
  	\`webhook_deliveries_id\` integer,
  	\`recording_imports_id\` integer,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`payload_locked_documents\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`users_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`media_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`courses_id\`) REFERENCES \`courses\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`webinars_id\`) REFERENCES \`webinars\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`enrollments_id\`) REFERENCES \`enrollments\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`attendance_id\`) REFERENCES \`attendance\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`webhook_deliveries_id\`) REFERENCES \`webhook_deliveries\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`recording_imports_id\`) REFERENCES \`recording_imports\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`INSERT INTO \`__new_payload_locked_documents_rels\`("id", "order", "parent_id", "path", "users_id", "media_id", "courses_id", "webinars_id", "enrollments_id", "attendance_id", "webhook_deliveries_id", "recording_imports_id") SELECT "id", "order", "parent_id", "path", "users_id", "media_id", "courses_id", "webinars_id", "enrollments_id", "attendance_id", "webhook_deliveries_id", "recording_imports_id" FROM \`payload_locked_documents_rels\`;`)
  await db.run(sql`DROP TABLE \`payload_locked_documents_rels\`;`)
  await db.run(sql`ALTER TABLE \`__new_payload_locked_documents_rels\` RENAME TO \`payload_locked_documents_rels\`;`)
  await db.run(sql`PRAGMA foreign_keys=ON;`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_order_idx\` ON \`payload_locked_documents_rels\` (\`order\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_parent_idx\` ON \`payload_locked_documents_rels\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_path_idx\` ON \`payload_locked_documents_rels\` (\`path\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_users_id_idx\` ON \`payload_locked_documents_rels\` (\`users_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_media_id_idx\` ON \`payload_locked_documents_rels\` (\`media_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_courses_id_idx\` ON \`payload_locked_documents_rels\` (\`courses_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_webinars_id_idx\` ON \`payload_locked_documents_rels\` (\`webinars_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_enrollments_id_idx\` ON \`payload_locked_documents_rels\` (\`enrollments_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_attendance_id_idx\` ON \`payload_locked_documents_rels\` (\`attendance_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_webhook_deliveries_id_idx\` ON \`payload_locked_documents_rels\` (\`webhook_deliveries_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_recording_imports_id_idx\` ON \`payload_locked_documents_rels\` (\`recording_imports_id\`);`)
  await db.run(sql`DROP INDEX \`attendance_peer_id_idx\`;`)
  await db.run(sql`CREATE INDEX \`attendance_peer_id_idx\` ON \`attendance\` (\`peer_id\`);`)
}
