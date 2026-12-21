import { rtk } from './rtk'
import { RealtimeError } from './errors'

export type RtkWebhook = {
  id: string
  name?: string
  url: string
  events?: string[]
  enabled?: boolean
}

export const listWebhooks = async (): Promise<RtkWebhook[]> => {
  try {
    const data = await rtk<RtkWebhook[]>('/webhooks')
    return Array.isArray(data) ? data : []
  } catch (err) {
    // RealtimeKit answers 404 "Webhook not found" when the app has no webhooks yet
    if (err instanceof RealtimeError && err.status === 404) return []
    throw err
  }
}

export const createWebhook = (url: string, events: string[]) =>
  rtk<RtkWebhook>('/webhooks', { body: { name: 'webinars app', url, events, enabled: true } })
