const MiB = 1024 * 1024

/** R2 needs parts of at least 5 MiB (except the last). */
const MIN_PART = 5 * MiB

const DEFAULT_PART = 32 * MiB

export const getPartSize = () => {
  const fromEnv = Number(process.env.RECORDING_PART_SIZE)
  return Number.isFinite(fromEnv) && fromEnv >= MIN_PART ? Math.floor(fromEnv) : DEFAULT_PART
}
