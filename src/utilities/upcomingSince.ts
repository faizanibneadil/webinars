/** Scheduled classes that started up to 6 hours ago still count as upcoming (teacher may start late). */
export const upcomingSince = () => new Date(Date.now() - 6 * 3600_000).toISOString()
