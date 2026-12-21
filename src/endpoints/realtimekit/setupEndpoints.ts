import type { Endpoint } from 'payload'

import { handleErrors, json, requireAdmin } from './responses'
import { runAppSetup } from '@/lib/realtimekit/appSetup'
import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'

export const setup: Endpoint = {
  path: '/realtimekit/setup',
  method: 'post',
  handler: handleErrors(async (req) => {
    const denied = requireAdmin(req)
    if (denied) return denied
    return json(await runAppSetup(req, { forcePresets: true }))
  }),
}

export const status: Endpoint = {
  path: '/realtimekit/status',
  method: 'get',
  handler: async (req) => {
    const denied = requireAdmin(req)
    if (denied) return denied
    return json({
      configured: isRealtimeConfigured(),
      appId: Boolean(process.env.REALTIMEKIT_APP_ID),
      apiToken: Boolean(process.env.REALTIMEKIT_API_TOKEN),
      accountId: Boolean(process.env.REALTIMEKIT_ACCOUNT_ID || process.env.CLOUDFLARE_ACCOUNT_ID),
    })
  },
}
