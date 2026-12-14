import type { CollectionConfig } from 'payload'

import { isAdmin } from '../access'

// Internal bookkeeping for the RealtimeKit integration. Only server code writes these
// (overrideAccess); admins can look at them in the admin panel.

const adminOnly = { read: isAdmin, create: () => false, update: () => false, delete: isAdmin }

/**
 * One row per handled webhook delivery (`rtk-uuid`) or one-time action
 * (for example "auto recording started for meeting session X"). The unique `key`
 * makes a second attempt fail, so repeats are skipped. Old rows are removed by the cron job.
 */
export const WebhookDeliveries: CollectionConfig = {
  slug: 'webhook-deliveries',
  admin: { hidden: true, useAsTitle: 'key', defaultColumns: ['key', 'event', 'createdAt'] },
  access: adminOnly,
  fields: [
    { name: 'key', type: 'text', required: true, unique: true, index: true },
    { name: 'event', type: 'text' },
  ],
  versions: false,
}

/**
 * Copy jobs for finished class recordings: RealtimeKit -> our R2 bucket. Big files are copied
 * in parts (R2 multipart upload), so a job can stop and continue later (webhook background
 * task, cron, or the teacher's "sync" button).
 */
export const RecordingImports: CollectionConfig = {
  slug: 'recording-imports',
  admin: {
    hidden: true,
    useAsTitle: 'recordingId',
    defaultColumns: ['recordingId', 'webinar', 'status', 'nextPart', 'attempts', 'updatedAt'],
  },
  access: adminOnly,
  fields: [
    { name: 'recordingId', type: 'text', required: true, unique: true, index: true },
    { name: 'webinar', type: 'relationship', relationTo: 'webinars', required: true, index: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      index: true,
      options: ['pending', 'done', 'failed'],
    },
    { name: 'downloadUrl', type: 'text' },
    { name: 'fileSize', type: 'number' },
    { name: 'recordingDuration', type: 'number' },
    { name: 'startedTime', type: 'text' },
    /** R2 multipart upload id (big files only) */
    { name: 'uploadId', type: 'text' },
    /** Uploaded parts: [{ partNumber, etag }] */
    { name: 'parts', type: 'json' },
    { name: 'nextPart', type: 'number', defaultValue: 1 },
    { name: 'partSize', type: 'number' },
    { name: 'attempts', type: 'number', defaultValue: 0 },
    { name: 'lastError', type: 'text' },
    /** Epoch ms: while in the future another run is working on this job */
    { name: 'lockedUntil', type: 'number' },
    { name: 'media', type: 'relationship', relationTo: 'media' },
  ],
  versions: false,
}
