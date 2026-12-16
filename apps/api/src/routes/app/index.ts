import type { FastifyInstance, FastifyRequest } from 'fastify'
import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { parisDate } from '../../lib/day-keys.js'

// Mel, 2026-11-04 (NEXUS Alpha) — « Mise à jour disponible »: the phone asks
// which build is the latest of its edition; Mel publishes one by dropping
// two files in <cwd>/uploads/app (the Docker volume) — the APK and
// latest-<edition>.json:
//   { "build": 202611051230, "version": "1.0.0", "file": "nexus-alpha-202611051230.apk",
//     "notes": { "fr": "…", "en": "…", "es": "…" } }
// ("url" in place of "file" for an APK hosted elsewhere). Public, like the
// login: an alpha tester logged out must still learn of a fix.

const EDITION = /^(alpha|full)$/
const APK = /^[\w.-]+\.apk$/

const appDir = () => process.env.NEXUS_APP_DIR || join(process.cwd(), 'uploads', 'app')

interface Latest {
  build: number
  version: string | null
  file: string | null
  url: string | null
  notes: Record<string, string>
}

function parseLatest(raw: unknown): Latest | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  if (typeof value.build !== 'number' || !Number.isInteger(value.build) || value.build <= 0)
    return null
  const file = typeof value.file === 'string' && APK.test(value.file) ? value.file : null
  const url = typeof value.url === 'string' && /^https?:\/\//.test(value.url) ? value.url : null
  if (!file && !url) return null
  const notes: Record<string, string> = {}
  if (value.notes && typeof value.notes === 'object') {
    for (const [language, text] of Object.entries(value.notes as Record<string, unknown>)) {
      if (/^[a-z]{2}$/.test(language) && typeof text === 'string')
        notes[language] = text.slice(0, 1000)
    }
  }
  return {
    build: value.build,
    version: typeof value.version === 'string' ? value.version : null,
    file,
    url,
    notes,
  }
}

// The signed-in account's end of beta when it is over, else null (no token,
// a bad one, or no end).
async function endedBeta(fastify: FastifyInstance, req: FastifyRequest): Promise<string | null> {
  if (!req.headers.authorization) return null
  try {
    await req.jwtVerify()
    if (req.user.type !== 'access') return null
    const user = await fastify.prisma.user.findUnique({
      where: { id: req.user.sub },
      select: { personalInfo: true },
    })
    const endsOn = (user?.personalInfo as { betaEndsOn?: unknown } | null)?.betaEndsOn
    return typeof endsOn === 'string' && endsOn < parisDate(new Date()) ? endsOn : null
  } catch {
    return null
  }
}

export default async function appRoutes(fastify: FastifyInstance): Promise<void> {
  const limit = { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }

  // { latest, betaEndedOn }: the newest build (null: none published, or an
  // unreadable file). Mel, 2026-11-04 — « on pourrait ne pas bloquer, mais
  // juste ne plus donner de MAJ »: an account past its end of beta
  // (personalInfo.betaEndsOn, from its invitation code) still works but is
  // offered no new build — betaEndedOn says since when. Logged out, or an
  // account without an end (Mel's): the newest build.
  fastify.get<{ Querystring: { edition?: string } }>('/latest', limit, async (req, reply) => {
    const edition = req.query.edition ?? 'alpha'
    if (!EDITION.test(edition)) {
      return reply.code(400).send({ data: null, error: { message: 'edition' } })
    }
    const betaEndedOn = await endedBeta(fastify, req)
    const latest = betaEndedOn
      ? null
      : await readFile(join(appDir(), `latest-${edition}.json`), 'utf8')
          .then((text) => parseLatest(JSON.parse(text)))
          .catch(() => null)
    return reply
      .header('cache-control', 'no-store')
      .send({ data: { latest, betaEndedOn }, error: null })
  })

  fastify.get<{ Params: { file: string } }>('/files/:file', limit, async (req, reply) => {
    const { file } = req.params
    if (!APK.test(file))
      return reply.code(404).send({ data: null, error: { message: 'not found' } })
    const path = join(appDir(), file)
    const info = await stat(path).catch(() => null)
    if (!info?.isFile())
      return reply.code(404).send({ data: null, error: { message: 'not found' } })
    return reply
      .header('content-type', 'application/vnd.android.package-archive')
      .header('content-length', String(info.size))
      .header('content-disposition', `attachment; filename="${file}"`)
      .send(createReadStream(path))
  })
}
