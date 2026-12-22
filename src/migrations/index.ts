import * as migration_20250929_111647 from './20250929_111647';
import * as migration_20261214_190823_v4_schema from './20261214_190823_v4_schema';
import * as migration_20261214_193147_username_login from './20261214_193147_username_login';
import * as migration_20261214_202045_roles_and_media_access from './20261214_202045_roles_and_media_access';
import * as migration_20261214_204706_tasks2_courses_webinars from './20261214_204706_tasks2_courses_webinars';
import * as migration_20261214_214859_realtimekit from './20261214_214859_realtimekit';
import * as migration_20261214_221301_realtime_jobs from './20261214_221301_realtime_jobs';
import * as migration_20261214_234850_task4_qa_fixes from './20261214_234850_task4_qa_fixes';
import * as migration_20261215_013409_task6_qa_fixes from './20261215_013409_task6_qa_fixes';
import * as migration_20261215_053002_task8_qa_fixes from './20261215_053002_task8_qa_fixes';
import * as migration_20261215_172442_w3_realtime from './20261215_172442_w3_realtime';
import * as migration_20261215_215511_perf_indexes from './20261215_215511_perf_indexes';
import * as migration_20261221_133045_stage_image from './20261221_133045_stage_image';
import * as migration_20261222_040854_class_notes from './20261222_040854_class_notes';
import * as migration_20261222_061209_trash from './20261222_061209_trash';

export const migrations = [
  {
    up: migration_20250929_111647.up,
    down: migration_20250929_111647.down,
    name: '20250929_111647',
  },
  {
    up: migration_20261214_190823_v4_schema.up,
    down: migration_20261214_190823_v4_schema.down,
    name: '20261214_190823_v4_schema',
  },
  {
    up: migration_20261214_193147_username_login.up,
    down: migration_20261214_193147_username_login.down,
    name: '20261214_193147_username_login',
  },
  {
    up: migration_20261214_202045_roles_and_media_access.up,
    down: migration_20261214_202045_roles_and_media_access.down,
    name: '20261214_202045_roles_and_media_access',
  },
  {
    up: migration_20261214_204706_tasks2_courses_webinars.up,
    down: migration_20261214_204706_tasks2_courses_webinars.down,
    name: '20261214_204706_tasks2_courses_webinars',
  },
  {
    up: migration_20261214_214859_realtimekit.up,
    down: migration_20261214_214859_realtimekit.down,
    name: '20261214_214859_realtimekit',
  },
  {
    up: migration_20261214_221301_realtime_jobs.up,
    down: migration_20261214_221301_realtime_jobs.down,
    name: '20261214_221301_realtime_jobs',
  },
  {
    up: migration_20261214_234850_task4_qa_fixes.up,
    down: migration_20261214_234850_task4_qa_fixes.down,
    name: '20261214_234850_task4_qa_fixes',
  },
  {
    up: migration_20261215_013409_task6_qa_fixes.up,
    down: migration_20261215_013409_task6_qa_fixes.down,
    name: '20261215_013409_task6_qa_fixes',
  },
  {
    up: migration_20261215_053002_task8_qa_fixes.up,
    down: migration_20261215_053002_task8_qa_fixes.down,
    name: '20261215_053002_task8_qa_fixes',
  },
  {
    up: migration_20261215_172442_w3_realtime.up,
    down: migration_20261215_172442_w3_realtime.down,
    name: '20261215_172442_w3_realtime',
  },
  {
    up: migration_20261215_215511_perf_indexes.up,
    down: migration_20261215_215511_perf_indexes.down,
    name: '20261215_215511_perf_indexes',
  },
  {
    up: migration_20261221_133045_stage_image.up,
    down: migration_20261221_133045_stage_image.down,
    name: '20261221_133045_stage_image',
  },
  {
    up: migration_20261222_040854_class_notes.up,
    down: migration_20261222_040854_class_notes.down,
    name: '20261222_040854_class_notes',
  },
  {
    up: migration_20261222_061209_trash.up,
    down: migration_20261222_061209_trash.down,
    name: '20261222_061209_trash'
  },
];
