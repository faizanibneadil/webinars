import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-d1-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE \`webinars\` ADD \`stage_image_id\` integer REFERENCES media(id) ON DELETE set null;`)
  await db.run(sql`CREATE INDEX \`webinars_stage_image_idx\` ON \`webinars\` (\`stage_image_id\`);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`PRAGMA foreign_keys=OFF;`)
  await db.run(sql`CREATE TABLE \`__new_webinars\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`title\` text NOT NULL,
  	\`description\` text,
  	\`thumbnail_id\` integer,
  	\`topic\` text,
  	\`start_time\` text NOT NULL,
  	\`duration\` numeric DEFAULT 60 NOT NULL,
  	\`status\` text DEFAULT 'draft' NOT NULL,
  	\`host_id\` integer,
  	\`course_id\` integer,
  	\`access_mode\` text NOT NULL,
  	\`meeting_id\` text,
  	\`features_whiteboard\` integer DEFAULT true,
  	\`features_auto_recording\` integer DEFAULT false,
  	\`features_chat\` integer DEFAULT true,
  	\`features_attendance\` integer DEFAULT false,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`thumbnail_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`host_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`course_id\`) REFERENCES \`courses\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`INSERT INTO \`__new_webinars\`("id", "title", "description", "thumbnail_id", "topic", "start_time", "duration", "status", "host_id", "course_id", "access_mode", "meeting_id", "features_whiteboard", "features_auto_recording", "features_chat", "features_attendance", "updated_at", "created_at") SELECT "id", "title", "description", "thumbnail_id", "topic", "start_time", "duration", "status", "host_id", "course_id", "access_mode", "meeting_id", "features_whiteboard", "features_auto_recording", "features_chat", "features_attendance", "updated_at", "created_at" FROM \`webinars\`;`)
  await db.run(sql`DROP TABLE \`webinars\`;`)
  await db.run(sql`ALTER TABLE \`__new_webinars\` RENAME TO \`webinars\`;`)
  await db.run(sql`PRAGMA foreign_keys=ON;`)
  await db.run(sql`CREATE INDEX \`webinars_thumbnail_idx\` ON \`webinars\` (\`thumbnail_id\`);`)
  await db.run(sql`CREATE INDEX \`webinars_start_time_idx\` ON \`webinars\` (\`start_time\`);`)
  await db.run(sql`CREATE INDEX \`webinars_status_idx\` ON \`webinars\` (\`status\`);`)
  await db.run(sql`CREATE INDEX \`webinars_host_idx\` ON \`webinars\` (\`host_id\`);`)
  await db.run(sql`CREATE INDEX \`webinars_course_idx\` ON \`webinars\` (\`course_id\`);`)
  await db.run(sql`CREATE INDEX \`webinars_access_mode_idx\` ON \`webinars\` (\`access_mode\`);`)
  await db.run(sql`CREATE INDEX \`webinars_meeting_id_idx\` ON \`webinars\` (\`meeting_id\`);`)
  await db.run(sql`CREATE INDEX \`webinars_updated_at_idx\` ON \`webinars\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`webinars_created_at_idx\` ON \`webinars\` (\`created_at\`);`)
}
