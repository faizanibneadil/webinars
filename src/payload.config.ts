import fs from 'fs'
import path from 'path'
import { sqliteD1Adapter } from '@payloadcms/db-d1-sqlite'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import { CloudflareContext, getCloudflareContext } from '@opennextjs/cloudflare'
import { GetPlatformProxyOptions } from 'wrangler'
import { r2Storage } from '@payloadcms/storage-r2'

import { Users } from './collections/Users'
import { Media } from './collections/Media'
import { Courses } from './collections/Courses'
import { Webinars } from './collections/Webinars'
import { Enrollments } from './collections/Enrollments'
import { Attendance } from './collections/Attendance'
import { ClassNotes } from './collections/ClassNotes'
import { RecordingImports } from './collections/RecordingImports'
import { WebhookDeliveries } from './collections/WebhookDeliveries'
import { RealtimeParticipants } from './collections/RealtimeParticipants'
import { directoryEndpoint } from './endpoints/directory'
import { enrollmentIndexes, relsIndexes } from './db/indexes'
import { realtimeRootEndpoints } from './endpoints/realtimekit'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)
const realpath = (value: string) => (fs.existsSync(value) ? fs.realpathSync(value) : undefined)

const isCLI = process.argv.some((value) =>
  realpath(value)?.endsWith(path.join('payload', 'bin.js')),
)
const isProduction = process.env.NODE_ENV === 'production'

const createLog =
  (level: string, fn: typeof console.log) => (objOrMsg: object | string, msg?: string) => {
    if (typeof objOrMsg === 'string') {
      fn(JSON.stringify({ level, msg: objOrMsg }))
    } else {
      fn(JSON.stringify({ level, ...objOrMsg, msg: msg ?? (objOrMsg as { msg?: string }).msg }))
    }
  }

const cloudflareLogger = {
  level: process.env.PAYLOAD_LOG_LEVEL || 'info',
  trace: createLog('trace', console.debug),
  debug: createLog('debug', console.debug),
  info: createLog('info', console.log),
  warn: createLog('warn', console.warn),
  error: createLog('error', console.error),
  fatal: createLog('fatal', console.error),
  silent: () => {},
} as any // Use PayloadLogger type when it's exported

const cloudflare =
  isCLI || !isProduction
    ? await getCloudflareContextFromWrangler()
    : await getCloudflareContext({ async: true })

/**
 * Origins whose browser requests may use the login cookie (CSRF allowlist). Any other Origin
 * gets no user. Previews (*.workers.dev) are same-origin and pass through custom-worker.ts,
 * which drops a same-origin Origin header so Payload falls back to Sec-Fetch-Site.
 */
const csrfOrigins = [
  'https://webinars.devslix.com',
  ...(isProduction ? [] : ['http://localhost:3000', 'http://127.0.0.1:3000']),
]

export default buildConfig({
  csrf: csrfOrigins,
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  auth: {
    // Cloudflare Workers can't run PBKDF2 with 600,000 iterations (Payload's default)
    passwordHashIterations: 100000,
  },
  collections: [
    Users,
    Media,
    Courses,
    Webinars,
    Enrollments,
    Attendance,
    ClassNotes,
    WebhookDeliveries,
    RecordingImports,
    RealtimeParticipants,
  ],
  endpoints: [...realtimeRootEndpoints, directoryEndpoint],
  // Server-only: the R2 bucket (class recording copies) and the D1 binding (atomic job locks,
  // cleanup) used by src/lib/realtimekit/
  custom: { r2: cloudflare.env.R2, d1: cloudflare.env.D1 },
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: sqliteD1Adapter({
    binding: cloudflare.env.D1,
    afterSchemaInit: [relsIndexes, enrollmentIndexes],
  }),
  logger: isProduction ? cloudflareLogger : undefined,
  storage: [
    r2Storage({
      bucket: cloudflare.env.R2,
      collections: { media: true },
    }),
  ],
})

// Adapted from https://github.com/opennextjs/opennextjs-cloudflare/blob/d00b3a13e42e65aad76fba41774815726422cc39/packages/cloudflare/src/api/cloudflare-context.ts#L328C36-L328C46
function getCloudflareContextFromWrangler(): Promise<CloudflareContext> {
  return import(/* webpackIgnore: true */ `${'__wrangler'.replaceAll('_', '')}`).then(
    ({ getPlatformProxy }) =>
      getPlatformProxy({
        environment: process.env.CLOUDFLARE_ENV,
        remoteBindings: isProduction,
      } satisfies GetPlatformProxyOptions),
  )
}
