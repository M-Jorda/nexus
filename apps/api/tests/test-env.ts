export function setTestEnv(): void {
  Object.assign(process.env, {
    NEXUS_DATABASE_URL: 'postgresql://nexus:test@localhost:5432/nexus_test',
    NEXUS_REDIS_URL: 'redis://localhost:6379',
    NEXUS_NEO4J_URI: 'bolt://localhost:7687',
    NEXUS_NEO4J_USER: 'neo4j',
    NEXUS_NEO4J_PASSWORD: 'test',
    NEXUS_JWT_SECRET: 'test-access-secret-at-least-32-characters',
    NEXUS_JWT_REFRESH_SECRET: 'test-refresh-secret-at-least-32-characters',
    NEXUS_TOTP_ENCRYPTION_KEY: '27234b1bd4b1427f347621dcd5eb8fa4c67580a249a343f7c3fee8df663bfd29',
    NEXUS_GEMINI_API_KEY: 'test-gemini-key',
    NEXUS_WHISPER_BASE_URL: 'http://localhost:9000',
    NEXUS_OPEN_FOOD_FACTS_BASE_URL: 'https://world.openfoodfacts.org',
    // A test file may fire over the 100 requests a minute of production.
    NEXUS_RATE_LIMIT_PER_MINUTE: '1000',
  })
}
