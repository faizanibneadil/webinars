import type { PayloadRequest } from 'payload'

import type { SetupReport } from './appSetup'
import { runAppSetup } from './appSetup'
import { isRealtimeConfigured } from '@/lib/realtimekit/api/rtk'
import { diagnoseCredentials } from '@/lib/realtimekit/api/diagnoseCredentials'

const SETUP_REPORT_KEY = 'realtimekit:setup-report'

export type StoredSetupReport = SetupReport & {
  checkedAt: string
  error?: string
  diagnosis?: unknown
}

/**
 * Runs the setup as a health check (presets, webhook, API token) and keeps the latest result
 * in a webhook-deliveries row, so the admin overview can show problems. Run by the cron job.
 */
export const checkAndStoreSetup = async (req: PayloadRequest): Promise<StoredSetupReport> => {
  let report: StoredSetupReport
  try {
    const stored = await getStoredSetupReport(req).catch((): null => null)
    report = {
      ...(await runAppSetup(req, { appliedPresetsVersion: stored?.presetsVersion })),
      checkedAt: new Date().toISOString(),
    }
  } catch (err) {
    report = {
      configured: isRealtimeConfigured(),
      presets: [],
      webhook: { url: null, status: 'failed' },
      checkedAt: new Date().toISOString(),
      error: String(err).slice(0, 500),
      diagnosis: await diagnoseCredentials().catch((e: unknown) => String(e)),
    }
  }
  // Delete + create keeps createdAt fresh (old dedup rows are removed by createdAt)
  await req.payload.delete({
    collection: 'webhook-deliveries',
    where: { key: { equals: SETUP_REPORT_KEY } },
    overrideAccess: true,
    req,
  })
  await req.payload.create({
    collection: 'webhook-deliveries',
    data: { key: SETUP_REPORT_KEY, event: JSON.stringify(report) },
    overrideAccess: true,
    req,
  })
  return report
}

export const getStoredSetupReport = async (
  req: Pick<PayloadRequest, 'payload'>,
): Promise<StoredSetupReport | null> => {
  const res = await req.payload.find({
    collection: 'webhook-deliveries',
    where: { key: { equals: SETUP_REPORT_KEY } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  try {
    return res.docs[0]?.event ? (JSON.parse(res.docs[0].event) as StoredSetupReport) : null
  } catch {
    return null
  }
}

/** Short human text for problems in a stored report, or null when all is fine. */
export const setupProblem = (r: StoredSetupReport | null): string | null => {
  if (!r || !r.configured) return null
  if (r.error) return r.error
  const bad = r.presets.filter((p) => p.status === 'failed')
  if (bad.length)
    return `Presets could not be created: ${bad.map((p) => `${p.name} (${p.error})`).join('; ')}`
  if (r.webhook.status === 'failed') return `Webhook could not be registered: ${r.webhook.error}`
  return null
}
