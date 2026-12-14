import { getPayload } from 'payload'
import config from '../../src/payload.config.js'

export const testUser = {
  username: 'dev',
  password: 'test',
}

/**
 * Seeds a test user for e2e admin tests.
 */
export async function seedTestUser(): Promise<void> {
  const payload = await getPayload({ config })

  // Delete existing test user if any
  await payload.delete({
    collection: 'users',
    where: {
      username: {
        equals: testUser.username,
      },
    },
    overrideAccess: true,
  })

  // Create fresh test user
  await payload.create({
    collection: 'users',
    data: { ...testUser, role: 'admin', teacherStatus: 'none' },
    overrideAccess: true,
    // Lets the users hook accept the admin role without a logged-in admin
    context: { allowRoleChange: true },
  })
}

/**
 * Cleans up test user after tests
 */
export async function cleanupTestUser(): Promise<void> {
  const payload = await getPayload({ config })

  await payload.delete({
    collection: 'users',
    where: {
      username: {
        equals: testUser.username,
      },
    },
    overrideAccess: true,
  })
}
