import type { CollectionAfterErrorHook } from 'payload'

import { LOCKED_MESSAGE, LOGIN_FAILED_MESSAGE } from '@/lib/authRules'

/**
 * Same answer for a wrong password and an unknown username (Payload's texts differ, which
 * would let a script check which usernames exist), and a clear text for a locked account.
 */
export const loginErrors: CollectionAfterErrorHook = ({ error }) => {
  if (error?.name === 'AuthenticationError') {
    return { response: { errors: [{ message: LOGIN_FAILED_MESSAGE }] }, status: 401 }
  }
  if (error?.name === 'LockedAuth') {
    return { response: { errors: [{ message: LOCKED_MESSAGE }] }, status: 429 }
  }
}
