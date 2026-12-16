import Redis from 'ioredis'
import fp from 'fastify-plugin'

// Atomically compares the stored refresh-token hash against the presented
// token's hash and, only if they match, overwrites it with the new hash —
// closing the TOCTOU window a plain GET-then-SET would leave open between
// two concurrent refresh requests racing to rotate the same token. Returns
// 1 on a successful compare-and-set, 0 if the stored value didn't match
// (already rotated, revoked, or never existed).
const ROTATE_REFRESH_TOKEN_SCRIPT = `
local stored = redis.call('GET', KEYS[1])
if stored == ARGV[1] then
  redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
  return 1
else
  return 0
end
`

export default fp(async (fastify) => {
  const redis = new Redis(fastify.config.NEXUS_REDIS_URL)
  redis.defineCommand('rotateRefreshToken', {
    numberOfKeys: 1,
    lua: ROTATE_REFRESH_TOKEN_SCRIPT,
  })
  fastify.decorate('redis', redis)
  fastify.addHook('onClose', async () => {
    redis.disconnect()
  })
})
