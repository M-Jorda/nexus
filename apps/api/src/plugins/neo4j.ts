import neo4j from 'neo4j-driver'
import fp from 'fastify-plugin'

export default fp(async (fastify) => {
  const driver = neo4j.driver(
    fastify.config.NEXUS_NEO4J_URI,
    neo4j.auth.basic(fastify.config.NEXUS_NEO4J_USER, fastify.config.NEXUS_NEO4J_PASSWORD),
  )
  fastify.decorate('neo4j', driver)
  fastify.addHook('onClose', async () => {
    await driver.close()
  })
})
