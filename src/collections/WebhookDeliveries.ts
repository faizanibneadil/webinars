import type { CollectionConfig } from 'payload'

import { isAdmin } from '@/access/isAdmin'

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
