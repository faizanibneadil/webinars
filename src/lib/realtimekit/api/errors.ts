export class RealtimeError extends Error {
  status: number
  constructor(message: string, status = 500) {
    super(message)
    this.name = 'RealtimeError'
    this.status = status
  }
}

export class RealtimeNotConfiguredError extends RealtimeError {
  constructor() {
    super(
      'Live classes are not set up yet: RealtimeKit app id / API token are missing on the server.',
      503,
    )
    this.name = 'RealtimeNotConfiguredError'
  }
}

/** RealtimeKit kept answering 429 (account-wide API rate limit): the caller should retry later. */
export class RealtimeBusyError extends RealtimeError {
  retryAfter: number
  constructor(message: string, retryAfter: number) {
    super(message, 429)
    this.name = 'RealtimeBusyError'
    this.retryAfter = retryAfter
  }
}
