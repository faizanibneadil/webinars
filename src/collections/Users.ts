import type { CollectionConfig } from 'payload'

export const Users: CollectionConfig = {
  slug: 'users',
  admin: {
    useAsTitle: 'username',
  },
  auth: {
    // Log in with username + password only; email login is turned off
    loginWithUsername: {
      allowEmailLogin: false,
      requireEmail: false,
    },
  },
  fields: [
    // Username (and optional email) added by auth
    // Add more fields as needed
  ],
  versions: false,
}
