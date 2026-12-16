import { z } from 'zod'

const envSchema = z.object({
  NEXUS_DATABASE_URL: z.string().url(),
  NEXUS_REDIS_URL: z.string().url(),
  NEXUS_NEO4J_URI: z.string(),
  NEXUS_NEO4J_USER: z.string(),
  NEXUS_NEO4J_PASSWORD: z.string(),
  NEXUS_JWT_SECRET: z.string().min(32),
  NEXUS_JWT_REFRESH_SECRET: z.string().min(32),
  // Mel, 2026-11-04 (NEXUS Alpha): the key of the invitation codes
  // (lib/invite-code.ts); unset: derived from NEXUS_JWT_SECRET.
  NEXUS_INVITE_SECRET: z.string().min(32).optional(),
  NEXUS_TOTP_ENCRYPTION_KEY: z.string().length(64),
  // Story 16.1: Gemini replaces Ollama for embeddings and chat. The key is a
  // secret — only in the root .env, never logged (see ai/gemini-client.ts).
  NEXUS_GEMINI_API_KEY: z.string().min(1),
  NEXUS_GEMINI_BASE_URL: z
    .string()
    .url()
    .default('https://generativelanguage.googleapis.com/v1beta'),
  // Configurable so Mel can switch model from AI Studio's free-tier list
  // without a code change.
  NEXUS_GEMINI_CHAT_MODEL: z.string().default('gemini-3.5-flash-lite'),
  NEXUS_GEMINI_EMBEDDING_MODEL: z.string().default('gemini-embedding-2'),
  NEXUS_GEMINI_EMBEDDING_DIMS: z.coerce.number().int().positive().default(768),
  // Mel, 2026-09-25: dictations are transcribed by Gemini (far better French
  // than the local Whisper `base`); 'whisper' switches back without a code change.
  NEXUS_TRANSCRIPTION_PROVIDER: z.enum(['gemini', 'whisper']).default('gemini'),
  // Epic 19 (FR-43): the dev digest Mel's cloud task e-mails every morning,
  // read from the mailbox over IMAP, read-only. Off while USER, PASSWORD
  // (an app password — secret, .env only) or SENDER is unset.
  NEXUS_DIGEST_IMAP_HOST: z.string().default('imap.gmail.com'),
  NEXUS_DIGEST_IMAP_PORT: z.coerce.number().int().positive().default(993),
  NEXUS_DIGEST_IMAP_USER: z.string().optional(),
  NEXUS_DIGEST_IMAP_PASSWORD: z.string().optional(),
  NEXUS_DIGEST_SENDER: z.string().optional(),
  NEXUS_WHISPER_BASE_URL: z.string().url(),
  // Mel, 2026-09-28: where the evening lesson reads NEXUS's own code (the
  // repo root, mounted read-only in the container); default: two levels up
  // from apps/api, i.e. the repo when run from a checkout.
  NEXUS_REPO_DIR: z.string().optional(),
  // Mel, 2026-10-05: most AI work goes to Claude through Mel's subscription
  // (`claude -p`, ai/claude-cli.ts), Gemini standing in when it can't. The
  // token comes from `claude setup-token` — a secret, .env only, never
  // logged. Unset or empty: Gemini does everything, as before.
  NEXUS_CLAUDE_OAUTH_TOKEN: z.string().optional(),
  NEXUS_CLAUDE_BIN: z.string().default('claude'),
  NEXUS_OPEN_FOOD_FACTS_BASE_URL: z.string().url(),
  // Full-text search moved to Open Food Facts' search service: the legacy
  // /cgi/search.pl answers 503 (checked 2026-09-24); product lookups stay on
  // the base URL.
  NEXUS_OPEN_FOOD_FACTS_SEARCH_URL: z.string().url().default('https://search.openfoodfacts.org'),
})

export type Env = z.infer<typeof envSchema>

export function parseEnv(): Env {
  return envSchema.parse(process.env)
}
