import { revalidateTag } from 'next/cache'

/**
 * Collection hook: a class or course changed, so the landing page's cached public data
 * (tag `landing`, see src/utilities/getLandingData.ts) is refreshed on the next visit. Hooks also run in
 * scripts and tests outside Next, where revalidateTag throws: ignore that.
 */
export const revalidateLanding = <T>({ doc }: { doc: T }): T => {
  try {
    revalidateTag('landing', 'max')
  } catch {
    // Not inside a Next.js request (scripts, tests, migrations)
  }
  return doc
}
