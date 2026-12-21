import type { PayloadRequest } from 'payload'

/**
 * Records a one-time key (webhook delivery id, or "auto recording for session X").
 * Returns false when the key was already recorded.
 */
export const claimOnce = async (req: PayloadRequest, key: string, event?: string) => {
  try {
    await req.payload.create({
      collection: 'webhook-deliveries',
      data: { key: key.slice(0, 300), event: event ?? null },
      overrideAccess: true,
      depth: 0,
    })
    return true
  } catch (err) {
    const { totalDocs } = await req.payload.count({
      collection: 'webhook-deliveries',
      where: { key: { equals: key.slice(0, 300) } },
      overrideAccess: true,
    })
    if (totalDocs > 0) return false
    throw err
  }
}

export const isClaimed = async (req: PayloadRequest, key: string) =>
  (
    await req.payload.count({
      collection: 'webhook-deliveries',
      where: { key: { equals: key.slice(0, 300) } },
      overrideAccess: true,
    })
  ).totalDocs > 0

export const releaseClaim = (req: PayloadRequest, key: string) =>
  req.payload
    .delete({
      collection: 'webhook-deliveries',
      where: { key: { equals: key.slice(0, 300) } },
      overrideAccess: true,
    })
    .catch((): null => null)

/** Removes dedup rows older than `days` (run by the cron job). Returns how many. */
export const cleanUpDeliveries = async (req: PayloadRequest, days = 7): Promise<number> => {
  const before = new Date(Date.now() - days * 86_400_000).toISOString()
  const d1 = (req.payload.config.custom as { d1?: any } | undefined)?.d1
  if (d1) {
    const res = await d1
      .prepare('DELETE FROM webhook_deliveries WHERE created_at < ?1')
      .bind(before)
      .run()
    return res.meta?.changes ?? 0
  }
  const res = await req.payload.delete({
    collection: 'webhook-deliveries',
    where: { createdAt: { less_than: before } },
    overrideAccess: true,
  })
  return res.docs.length
}
