import type { PayloadRequest } from 'payload'

import { realtimeErrorResult } from '@/services/liveClass/realtimeErrors'
import { toResponse } from '@/utilities/toResponse'
import { checkIsAdmin } from '@/access/utilities'

export const json = (body: unknown, status = 200) => Response.json(body, { status })

export const fail = (status: number, error: string, extra?: object) =>
  json({ error, ...extra }, status)

/** RealtimeKit errors thrown outside the services (setup) answer like the services do */
export const handleErrors =
  (fn: (req: PayloadRequest) => Promise<Response>) =>
  async (req: PayloadRequest): Promise<Response> => {
    try {
      return await fn(req)
    } catch (err) {
      const result = realtimeErrorResult(req, err)
      if (result) return toResponse(result)
      throw err
    }
  }

export const readBody = async <T>(req: PayloadRequest): Promise<Partial<T>> =>
  ((await req.json?.().catch(() => ({}))) ?? {}) as Partial<T>

export const routeId = (req: PayloadRequest) => req.routeParams?.id

export const requireAdmin = (req: PayloadRequest) =>
  checkIsAdmin(req.user) ? null : fail(req.user ? 403 : 401, 'Admins only.')
