import type { FastifyRequest } from 'fastify'

// Mobile has no cookie jar and must receive the raw refresh token as a JSON
// value to store in SecureStore. Web relies exclusively on the httpOnly
// cookie — including the token in its JSON response too would let any
// page JavaScript (including an XSS payload) read it directly, defeating
// httpOnly's entire purpose. This explicit opt-in header keeps that
// exposure limited to clients that actually declare themselves mobile.
export function isMobileClient(req: FastifyRequest): boolean {
  return req.headers['x-client-type'] === 'mobile'
}
