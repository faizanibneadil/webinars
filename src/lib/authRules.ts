/** Auth limits shared by the Users collection (server) and the sign-up/login forms (browser). */

export const PASSWORD_MIN_LENGTH = 8
export const NAME_MAX_LENGTH = 80
/** How long a login lasts: 7 days */
export const SESSION_SECONDS = 7 * 24 * 60 * 60

export const LOGIN_FAILED_MESSAGE = 'Wrong username or password.'
export const LOCKED_MESSAGE =
  'Too many failed log in attempts. Please wait a few minutes and try again.'
export const RATE_LIMITED_MESSAGE =
  'Too many attempts from your network. Please wait a minute and try again.'
