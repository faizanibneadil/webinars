import type { Endpoint } from 'payload'

import { webhook } from './webhookEndpoint'
import { setup, status } from './setupEndpoints'
import { cron } from './cronEndpoint'

// REST API for live classes (all JSON). The webinar endpoints are thin wrappers over
// src/services/liveClass/, which the server actions (src/actions/live.ts) use too.
//
//   POST /api/webinars/:id/join            -> { authToken, role, preset, meetingId?, webinar }
//                                          (the participant token is reused until near expiry)
//   GET  /api/webinars/:id/live-status     -> { status, startTime, canJoin } (cheap; the waiting
//                                          room polls it instead of /join)
//   POST /api/webinars/:id/start           staff: scheduled/live -> live, meeting opened.
//                                          draft -> 409 (schedule it first); ended -> 409 unless
//                                          body { restart: true }; cancelled -> 409
//   POST /api/webinars/:id/end             staff: stops recording, closes meeting, status -> ended
//                                          (only live or ended; others -> 409)
//   POST /api/webinars/:id/remove-student  staff: body { userId, allow? } remove a student from
//                                          the live room (join refuses them) or let them back in
//   GET  /api/webinars/:id/recording       staff: { recording: { id, status } | null, imports }
//   POST /api/webinars/:id/recording       staff: body { action: 'start' | 'stop' }
//   POST /api/webinars/:id/recordings/sync staff: queue + copy finished recordings that are missing
//   POST /api/realtimekit/webhook          RealtimeKit -> app (signature checked, deduped by rtk-uuid;
//                                          participant events are idempotent by peer id instead)
//   POST /api/realtimekit/cron             cron job (custom-worker.ts) or admin: continue copies
//   POST /api/realtimekit/setup            admin: create presets + register webhook
//   GET  /api/realtimekit/status           admin: is RealtimeKit configured?

export const realtimeRootEndpoints: Endpoint[] = [webhook, setup, status, cron]
