export const REFRESH_COOKIE_NAME = 'nexus_refresh_token'

export const REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  path: '/api/v1/auth',
  sameSite: 'lax' as const,
  secure: false,
  maxAge: 60 * 60 * 24 * 7,
}
