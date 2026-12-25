# Payload Cloudflare Template

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/payloadcms/payload/tree/3.x/templates/with-cloudflare-d1)

This template comes configured with the bare minimum to get started on anything you need. See [Worker limits](#worker-limits) for deployment limits.

## Quick start

This template can be deployed directly to Cloudflare Workers by clicking the button to take you to the setup screen.

From there you can connect your code to a git provider such Github or Gitlab, name your Workers, D1 Database and R2 Bucket as well as attach any additional environment variables or services you need.

## Quick Start - local setup

To spin up this template locally, follow these steps:

### Clone

After you click the `Deploy` button above, you'll want to have standalone copy of this repo on your machine. Cloudflare will connect your app to a git provider such as Github and you can access your code from there.

### Local Development

## How it works

Out of the box, using [`Wrangler`](https://developers.cloudflare.com/workers/wrangler/) will automatically create local bindings for you to connect to the remote services and it can even create a local mock of the services you're using with Cloudflare.

We've pre-configured Payload for you with the following:

### Collections

See the [Collections](https://payloadcms.com/docs/configuration/collections) docs for details on how to extend this functionality.

- #### Users (Authentication)

  Users are auth-enabled collections that have access to the admin panel.

  For additional help, see the official [Auth Example](https://github.com/payloadcms/payload/tree/main/examples/auth) or the [Authentication](https://payloadcms.com/docs/authentication/overview#authentication-overview) docs.

- #### Media

  This is the uploads enabled collection.

### Image Storage (R2)

Images will be served from an R2 bucket which you can then further configure to use a CDN to serve for your frontend directly.

### D1 Database

The Worker will have direct access to a D1 SQLite database which Wrangler can connect locally to, just note that you won't have a connection string as you would typically with other providers.

You can enable read replicas by adding `readReplicas: 'first-primary'` in the DB adapter and then enabling it on your D1 Cloudflare dashboard. Read more about this feature on [our docs](https://payloadcms.com/docs/database/sqlite#d1-read-replicas).

## Working with Cloudflare

Firstly, after installing dependencies locally you need to authenticate with Wrangler by running:

```bash
pnpm wrangler login
```

This will take you to Cloudflare to login and then you can use the Wrangler CLI locally for anything, use `pnpm wrangler help` to see all available options.

Wrangler is pretty smart so it will automatically bind your services for local development just by running `pnpm dev`.

## Deployments

When you're ready to deploy, first make sure you have created your migrations:

```bash
pnpm payload migrate:create
```

Then run the following command:

```bash
pnpm run deploy
```

This will spin up Wrangler in `production` mode, run any created migrations, build the app and then deploy the bundle up to Cloudflare.

That's it! You can if you wish move these steps into your CI pipeline as well.

## Enabling logs

By default logs are not enabled for your API, we've made this decision because it does run against your quota so we've left it opt-in. But you can easily enable logs in one click in the Cloudflare panel, [see docs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/#enable-workers-logs).

### Logger Configuration

This template includes a custom console-based logger compatible with Cloudflare Workers. Payload's default logger uses `pino-pretty`, which relies on Node.js APIs not available in Workers and would cause `fs.write is not implemented` errors.

The custom logger in `payload.config.ts`:

- Routes logs through `console.*` methods which Workers handles correctly
- Outputs JSON-formatted logs for Cloudflare observability
- Only active in production (development uses the default `pino-pretty` for better DX)

You can control the log level via the `PAYLOAD_LOG_LEVEL` environment variable (e.g., `debug`, `info`, `warn`, `error`).

### Diagnostic Channel Errors

If you see "Failed to publish diagnostic channel message" errors in your observability logs, these typically come from the `undici` HTTP client library. The template includes `skipSafeFetch: true` in the Media collection to use native fetch instead of undici for file uploads, which helps reduce these errors.

Cloudflare Workers runs in an [isolated environment that cannot access private IP ranges](https://developers.cloudflare.com/workers-vpc/examples/route-across-private-services/) by default, providing built-in SSRF protection. This makes `skipSafeFetch` safe to use.

## Known issues

### GraphQL

We are currently waiting on some issues with GraphQL to be [fixed upstream in Workers](https://github.com/cloudflare/workerd/issues/5175) so full support for GraphQL is not currently guaranteed when deployed.

### Worker limits

Workers Free and Workers Paid both have a [Worker size limit](https://developers.cloudflare.com/workers/platform/limits/#worker-size) of **64 MiB uncompressed**, with no compressed size limit. This includes your application code and its dependencies.

The Workers Free plan has a [CPU time limit of 10 ms per HTTP request](https://developers.cloudflare.com/workers/platform/limits/#cpu-time), which authentication and server-side rendering workloads can exceed.

## Questions

If you have any issues or questions, reach out to us on [Discord](https://discord.com/invite/payload) or start a [GitHub discussion](https://github.com/payloadcms/payload/discussions).
# webinars

## CI/CD (GitHub Actions → Cloudflare)

| Branch | Workflow | URL | D1 | R2 |
| --- | --- | --- | --- | --- |
| `main` | `deploy-production.yml` | https://webinars.devslix.com | `webinars` | `webinars` |
| any other branch | `deploy-preview.yml` | `https://<branch>-webinars.<subdomain>.workers.dev` | `webinars-preview` (shared) | `webinars-preview` (shared) |

Both workflows run Payload migrations first, then build with OpenNext and deploy.
Deleting a branch removes its Preview (`delete-preview.yml`).

Required GitHub repository secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
`PAYLOAD_SECRET_PRODUCTION`, `PAYLOAD_SECRET_PREVIEW`.

Because all Previews share one database, a migration added on one branch is applied to
the shared preview database and every other Preview sees it too.

## RealtimeKit (live classes) setup

Live classes use [Cloudflare RealtimeKit](https://developers.cloudflare.com/realtime/realtimekit/).
RealtimeKit client code is in `src/lib/realtimekit/`, the live-class logic in
`src/services/liveClass/` and the API routes in `src/endpoints/realtimekit/`. Without the
settings below the app still works; joining a class answers `503 realtime_not_configured`.

**One-time setup**

1. Cloudflare dashboard → **Realtime → RealtimeKit** → create an app (e.g. `webinars`). Copy its **App ID**.
   Apps made in the dashboard already include the `webinar_presenter` and `webinar_viewer` presets.
2. Create an API token (My Profile → API Tokens) with the **Realtime** (or Realtime Admin) permission
   for this account.
3. GitHub repo → Settings → Secrets → Actions, add:
   - `REALTIMEKIT_APP_ID` = the App ID
   - `REALTIMEKIT_API_TOKEN` = the token
   (`CLOUDFLARE_ACCOUNT_ID` is reused as the RealtimeKit account id.)
4. Re-run the **Deploy production** workflow. The deploy passes these to the Worker as secrets.
5. The first meeting created in production registers the webhook automatically
   (`https://webinars.devslix.com/api/realtimekit/webhook`) and creates missing presets.
   To do it right away, an admin can `POST /api/realtimekit/setup` (logged in); `GET /api/realtimekit/status`
   shows whether the settings are present.

No webhook secret is needed: RealtimeKit signs every webhook with RSA-SHA256 (`rtk-signature`) and the
app verifies it with RealtimeKit's public key.

**Optional env vars:** `REALTIMEKIT_ACCOUNT_ID` (overrides the account id), `PUBLIC_SERVER_URL`
(base URL for the webhook), `REALTIMEKIT_WEBHOOK_PUBLIC_KEY` (PEM, overrides the fetched key; used in tests),
`REALTIMEKIT_AUTO_SETUP=false` (turn off the automatic webhook/preset setup).

**API** (JSON, logged-in user cookie or JWT)

| Route | Who | What |
| --- | --- | --- |
| `POST /api/webinars/:id/join` | staff, or students with access | Adds the user to the meeting, returns `{ authToken, role, preset, webinar }`. Staff get `webinar_presenter` (`webinar_presenter_noboard` when the class has *Whiteboard* off), students `webinar_viewer` (`webinar_viewer_nochat` when *Chat* is off), so RealtimeKit enforces the toggles. Students can only join while the class is `live` (409 `not_started` / `ended` otherwise). |
| `POST /api/webinars/:id/start` | host, co-hosts, course staff, admin | Opens the meeting, status `scheduled`/`live` → `live`. 409 `draft` (schedule it first), 409 `ended` (send `{ "restart": true }` to open it again), 409 `cancelled`. |
| `POST /api/webinars/:id/end` | staff | Stops recording, closes the meeting (everyone leaves), status → `ended`. Only for live (or already ended) classes: 409 for draft, scheduled and cancelled. If the meeting cannot be closed: 502/503 `room_not_closed` and the class stays `live`; an admin can send `{ "force": true }` to mark it ended all the same (the room may still be open). |
| `POST /api/webinars/:id/remove-student` | staff | Body `{ userId }`: removes a student from the live room (their RealtimeKit participant is deleted, so old tokens stop working) and join answers 403 `removed`. `{ userId, allow: true }` lets them back in. Teachers of the class cannot be removed. |
| `GET /api/webinars/:id/recording` | staff | `{ recording: { id, status } \| null, imports: [{ recordingId, status, progress, ... }] }` |
| `POST /api/webinars/:id/recording` | staff | Body `{ "action": "start" \| "stop" }` (only while live). |
| `POST /api/webinars/:id/recordings/sync` | staff | Queues finished recordings the webhook missed (or that failed) and copies in the background. |
| `POST /api/realtimekit/webhook` | RealtimeKit | Signed webhook (see below), deduplicated by `rtk-uuid`. |
| `POST /api/realtimekit/cron` | cron trigger / admin | Continues unfinished recording copies, cleans old webhook dedup rows. |

**What happens automatically**

- A webinar saved as `scheduled` or `live` gets a RealtimeKit meeting (`meetingId`, staff-only field).
  If that fails, the meeting is created on the first join/start instead.
- Every webhook delivery is handled once (`rtk-uuid` stored in `webhook-deliveries`, kept 7 days).
- `meeting.started` webhook: when the webinar's *Auto recording* toggle is on, recording starts,
  at most once per meeting session, so a retried/replayed event never restarts a recording the
  teacher stopped.
- A recording films only the stage. RealtimeKit's cloud recorder opens our page
  `/record/<id>/<key>` (`src/components/Recorder/`; the key is derived from `PAYLOAD_SECRET`), which
  draws the stage exactly as students see it and plays everyone's sound. No chat, names, controls
  or student video. In local development RealtimeKit cannot reach that page and films its own layout.
- `meeting.participantJoined/Left`: when *Track attendance* is on, attendance rows are written for
  students only (host, co-hosts, course staff and admins are not counted). `meeting.ended` closes rows still open.
- `recording.statusUpdate` (UPLOADED): the webhook only queues a copy job (`recording-imports`) and
  answers at once. The copy runs in the background of that request (~30 s), and the cron trigger
  (`custom-worker.ts`, every 15 minutes, up to 12 minutes per run) continues big files: they are
  copied in 32 MiB parts (R2 multipart upload + HTTP Range), so a stopped copy resumes where it left off.
  The file lands in the `webinars` R2 bucket (`recording-<webinarId>-<recordingId>.mp4`) and a `media`
  entry is created, linked to the webinar, owned by the host, with *Show to students* off.
  RealtimeKit keeps its copy for 7 days (an expired link is refreshed from the API), so
  `recordings/sync` can re-import within that time.

## Live class room (`/live/:id`)

A custom UI on the RealtimeKit **Web Core SDK** (`@cloudflare/realtimekit` v2, no prebuilt UI kit).
Code: `src/app/(frontend)/live/[id]/page.tsx` (server access check) and `src/components/LiveRoom/`.

- Who enters: host, co-hosts, course staff and admins as presenters; students with access as
  viewers (same rules as `POST /api/webinars/:id/join`). Others see "no access".
- The stage shows one main thing, a teacher's shared screen or the whiteboard (starting one
  stops the other), with the teacher's camera in a round bubble teachers can drag. Its place
  (and the image below) is the same for everyone: broadcast `class-stage-state` on drop; a
  newcomer asks with `class-stage-sync` and one teacher answers. With neither, the camera fills
  the stage; with the camera off too, the class's stage image (else its thumbnail) shows. A
  teacher picks the stage image under Devices; it is saved on the class (`stageImage`).
- Presenters: screen share, mic/camera, whiteboard (only when `features.whiteboard`
  is on), record start/stop (via `POST /api/webinars/:id/recording`),
  people list, raised hands with "Let speak", mute, remove from stage, leave, end class
  (`POST /api/webinars/:id/end`, then everyone is removed).
- Whiteboard: our own (`src/components/Whiteboard/`, shared by `LiveRoom/ClassBoard/`): pencil,
  rectangle, circle, triangle, text, and arrows that stay attached to the shapes they join.
  Teachers draw; students only watch. The sheet is 16:9 on every screen and pan and zoom are
  shared, so everyone sees the same part. Changes go out as `class-board` broadcasts (at most
  one per 300 ms, the SDK allows five a second); a newcomer asks with `class-board-sync`. The
  board is never stored on the server: it lives in the open tabs, plus the teacher's
  `sessionStorage` so a reload mid-class keeps it.
- Students: watch the stage with the mic off, raise/lower hand, and speak once a teacher lets
  them (mic only: the student presets do not allow video, so a student never shows on stage).
- Notes panel (students only): one private note per student and class (`class-notes`), saved
  while typing. Only its writer can read it, not teachers or admins; after the class it is on
  the student's class page.
- Chat panel only when `features.chat` is on. Waiting screen (checks every 15 s), ended,
  not set up (503), no access, device errors, reconnecting banner, connection lost.
- **Try it without RealtimeKit:** `pnpm dev`, then open `/live/<id>?mock=1` (development only;
  production ignores `?mock`). `window.__mockRoom` has helpers: `raiseHand()`, `chat(name, text)`,
  `reconnect()`, `drop()`, `endClass()`, `toggleWhiteboard()`, `shareScreen()`, `grant()`, `deny()`,
  `moveBubble(x, y)`, `stageImage(url)`, `boardItems(items)`.
