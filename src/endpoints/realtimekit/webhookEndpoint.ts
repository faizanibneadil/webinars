import type { Endpoint } from 'payload'

import { verifyWebhookSignature } from '@/lib/realtimekit/webhook/verifyWebhookSignature'
import { fail, json } from './responses'
import type { WebhookEvent } from '@/lib/realtimekit/webhook/types'
import { handleParticipantEvent, isParticipantEvent } from '@/lib/realtimekit/webhook/attendance'
import { claimOnce, isClaimed } from '@/lib/realtimekit/webhook/deliveries'
import { handleWebhookEvent } from '@/lib/realtimekit/webhook/handleWebhookEvent'
import { sha256Hex } from '@/lib/realtimekit/webhook/sha256Hex'

export const webhook: Endpoint = {
  path: '/realtimekit/webhook',
  method: 'post',
  disableAuth: true,
  handler: async (req) => {
    const body = await req.arrayBuffer!()
    let ok = false
    try {
      ok = await verifyWebhookSignature(body, req.headers.get('rtk-signature'))
    } catch (err) {
      req.payload.logger.error({ err: String(err), msg: 'RealtimeKit webhook key error' })
      return fail(503, 'Could not verify signature right now.')
    }
    if (!ok) return fail(401, 'Invalid signature.')

    let event: WebhookEvent
    try {
      event = JSON.parse(new TextDecoder().decode(body))
    } catch {
      return fail(400, 'Invalid JSON.')
    }

    // Participant join/leave: the busiest events (one per student per connection). They are
    // idempotent by peer id (unique attendance.peer_id), so they skip the delivery dedup
    // writes and cost at most a few queries.
    if (isParticipantEvent(event)) {
      try {
        const result = await handleParticipantEvent(req, event)
        return json({ ok: true, result })
      } catch (err) {
        req.payload.logger.error({
          err: String(err),
          event: event.event,
          msg: 'RealtimeKit webhook failed',
        })
        return fail(500, 'Webhook processing failed.')
      }
    }

    // Each delivery has a unique rtk-uuid: a repeated delivery is answered but not handled again
    const deliveryId = req.headers.get('rtk-uuid')?.trim() || null
    const deliveryKey = deliveryId ? `delivery:${deliveryId}` : null
    if (deliveryKey && (await isClaimed(req, deliveryKey))) {
      return json({ ok: true, result: 'duplicate delivery' })
    }

    try {
      const result = await handleWebhookEvent(req, event, `body:${await sha256Hex(body)}`)
      if (deliveryKey) await claimOnce(req, deliveryKey, event.event).catch(() => false)
      req.payload.logger.info({ msg: 'RealtimeKit webhook', event: event.event, result })
      return json({ ok: true, result })
    } catch (err) {
      // 5xx so RealtimeKit retries (handlers are idempotent)
      req.payload.logger.error({
        err: String(err),
        event: event.event,
        msg: 'RealtimeKit webhook failed',
      })
      return fail(500, 'Webhook processing failed.')
    }
  },
}
