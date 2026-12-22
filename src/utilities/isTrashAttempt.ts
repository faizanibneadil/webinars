/** Payload moves a doc to the trash with an update that sets `deletedAt`. */
export const isTrashAttempt = (data: unknown): boolean =>
  Boolean((data as { deletedAt?: unknown } | null | undefined)?.deletedAt)
