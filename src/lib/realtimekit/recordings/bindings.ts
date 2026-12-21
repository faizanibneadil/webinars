import type { Payload } from 'payload'

export type R2Part = { partNumber: number; etag: string }

type R2Upload = {
  uploadId: string
  uploadPart: (partNumber: number, value: any) => Promise<R2Part>
  complete: (parts: R2Part[]) => Promise<unknown>
  abort: () => Promise<void>
}

export type R2Like = {
  put: (key: string, value: any, options?: any) => Promise<unknown>
  head: (key: string) => Promise<{ size: number } | null>
  createMultipartUpload: (key: string, options?: any) => Promise<R2Upload>
  resumeMultipartUpload: (key: string, uploadId: string) => R2Upload
}

type D1Like = {
  prepare: (sql: string) => {
    bind: (...values: unknown[]) => { run: () => Promise<{ meta?: { changes?: number } }> }
  }
}

export const custom = (payload: Payload) =>
  (payload.config.custom ?? {}) as { r2?: R2Like; d1?: D1Like }
